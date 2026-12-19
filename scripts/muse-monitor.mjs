// ~/ops/monitors/muse-monitor.mjs — READ-ONLY check that Muse / the Social queue still work.
//
// pm2 "muse-monitor". Every 30 min:
//   • Muse client is running: pm2 "muse-client" online (WSL) or muse_sync.py on Windows
//   • muse_feed_state.json was refreshed recently (loop is --watch 15; stale after 60 min)
//   • muse_loi.txt (the client's error report) has no new error lines
//   • Social app answers on 127.0.0.1:8788 and its queue (data/db.json) has no overdue
//     PENDING slot (runAt > 30 min ago), no FAIL items, and a next slot exists
// Telegram (Elliott bot/channel): an alert only when the set of problems changes
// (same kinds of problem are one alert, repeated every 6 h at most) + a short summary at 07:30 and 20:30 (VN),
// right after the 07:00 / 20:00 posting slots. It never posts, publishes or edits.
//
// CLI: node muse-monitor.mjs --once | --test-telegram
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

const HOME = process.env.HOME || "/home/duong";
const MUSE = process.env.MUSE_DIR || "/mnt/f/Claude/Dao Ly/muse-client";
// pm2 may belong to another Node install than the one running this script
const PM2 = [path.join(path.dirname(process.execPath), "pm2"), "/usr/local/bin/pm2", "/usr/bin/pm2"].find((f) => fs.existsSync(f)) || "pm2";
const SOCIAL_DB = "/var/www/Social-Media-Manager-App/data/db.json";
const SOCIAL_URL = "http://127.0.0.1:8788/";
const PS = "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe";
const STATE_FILE = path.join(HOME, "ops/monitors/muse-monitor.state.json");
const TICK_MS = 30 * 60_000;
const STALE_MS = 60 * 60_000;
const OVERDUE_MS = 30 * 60_000;
const REPEAT_MS = 6 * 3_600_000;
const NO_VIDEO_MS = 3 * 3_600_000; // Muse gets prompts but delivers nothing
const ONCE = process.argv.includes("--once");
const TEST_TG = process.argv.includes("--test-telegram");

function readEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const i = line.indexOf("=");
    if (i > 0 && !line.startsWith("#")) out[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"|"$/g, "");
  }
  return out;
}
const ENV = readEnvFile(path.join(HOME, "Elliot/.env"));
const TG_BASE = (ENV.TELEGRAM_API_BASE_URL || ENV.TELEGRAM_API_BASE || "https://api.telegram.org").replace(/\/+$/, "");
const log = (m) => console.log(`${new Date().toISOString()} ${m}`);
const esc = (s) => String(s ?? "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]);
const ago = (ms) => (ms < 5_400_000 ? `${Math.round(ms / 60_000)} phút` : `${(ms / 3_600_000).toFixed(1)} giờ`);
const vnTime = (iso) => new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString().slice(5, 16).replace("T", " ");

async function tg(text) {
  if (ONCE) { console.log("[telegram suppressed --once]\n" + text); return true; }
  if (!ENV.TELEGRAM_BOT_TOKEN || !ENV.TELEGRAM_CHAT_ID) { log("telegram not configured"); return false; }
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(`${TG_BASE}/bot${ENV.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: ENV.TELEGRAM_CHAT_ID, text, parse_mode: "HTML", disable_web_page_preview: true }),
        signal: AbortSignal.timeout(15_000),
      });
      if (r.ok) return true;
      log(`telegram HTTP ${r.status} (attempt ${attempt})`);
      if (r.status >= 400 && r.status < 500 && r.status !== 429) return false;
    } catch (e) {
      log(`telegram error ${e?.name || e}${e?.cause?.code ? " " + e.cause.code : ""} (attempt ${attempt})`);
    }
    await new Promise((res) => setTimeout(res, attempt * 10_000));
  }
  return false;
}

function museProcessCount() {
  try {
    const out = execFileSync(
      PS,
      ["-NoProfile", "-NonInteractive", "-Command",
        "@(Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -match 'muse_sync' }).Count"],
      { encoding: "utf8", timeout: 60_000 },
    );
    const n = parseInt(out.trim(), 10);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null; // Windows interop unavailable → unknown, not "down"
  }
}

// true/false = pm2 says muse-client is / is not online; null = cannot ask pm2
function museLinuxOnline(name = "muse-client") {
  try {
    const out = execFileSync(PM2, ["jlist"], {
      encoding: "utf8", timeout: 30_000, maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"],
      env: { ...process.env, PATH: `${path.dirname(process.execPath)}:${process.env.PATH}` },
    });
    const list = JSON.parse(out.slice(out.indexOf("[{")));
    return list.some((a) => a.name === name && a.pm2_env?.status === "online");
  } catch {
    return null;
  }
}

// age of the newest downloaded clip in muse-raw; null when the folder cannot be read
function newestVideoAge() {
  try {
    const dir = path.join(MUSE, "..", "muse-raw");
    const times = fs.readdirSync(dir).filter((f) => f.endsWith(".mp4")).map((f) => fs.statSync(path.join(dir, f)).mtimeMs);
    return times.length ? Date.now() - Math.max(...times) : null;
  } catch {
    return null;
  }
}

function mtimeAge(file) {
  try { return Date.now() - fs.statSync(file).mtimeMs; } catch { return null; }
}

function museErrors() {
  try {
    return fs.readFileSync(path.join(MUSE, "muse_loi.txt"), "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

async function socialUp() {
  try {
    const r = await fetch(SOCIAL_URL, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
    return r.status < 500;
  } catch {
    return false;
  }
}

function queueState(now) {
  try {
    const d = JSON.parse(fs.readFileSync(SOCIAL_DB, "utf8"));
    const q = Array.isArray(d.queue) ? d.queue : [];
    let web = {};
    try { web = JSON.parse(fs.readFileSync(path.join(MUSE, "posted_web.json"), "utf8")); } catch { /* none yet */ }
    const byWeb = (i) => d.queueConfig?.[i.platform]?.auto === false && web[`${i.platform}:${i.clip}`];
    const overdue = q.filter((i) => i.status === "PENDING" && Date.parse(i.runAt) < now - OVERDUE_MS && !byWeb(i));
    const failed = q.filter((i) => i.status === "FAIL");
    const next = q.filter((i) => i.status === "PENDING" && Date.parse(i.runAt) >= now - OVERDUE_MS)
      .sort((a, b) => Date.parse(a.runAt) - Date.parse(b.runAt))[0];
    const pubs = Array.isArray(d.publications) ? d.publications : [];
    const since = now - 24 * 3_600_000;
    const pub24 = pubs.filter((p) => Date.parse(p.createdAt || 0) >= since);
    return {
      ok: true,
      overdue: overdue.map((i) => `clip ${i.clip} ${i.platform} (${vnTime(i.runAt)})`),
      failed: failed.map((i) => `clip ${i.clip} ${i.platform}${i.error ? ": " + String(i.error).slice(0, 60) : ""}`),
      next: next ? `clip ${next.clip} ${next.platform} lúc ${vnTime(next.runAt)}` : null,
      pubOk24: pub24.filter((p) => p.status === "SUCCESS").length,
      pubBad24: pub24.filter((p) => p.status !== "SUCCESS").length,
    };
  } catch (e) {
    return { ok: false, err: String(e?.message || e).slice(0, 80) };
  }
}

const st = Object.assign({ key: "", alertedAt: 0, lastSummary: "" }, (() => { try { return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")); } catch { return {}; } })());
const save = () => { fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true }); fs.writeFileSync(STATE_FILE, JSON.stringify(st, null, 1)); };

async function tick() {
  const now = Date.now();
  const win = museProcessCount();
  const linux = museLinuxOnline();
  // total running copies; null when nothing was seen but one side could not be checked
  const seen = (win || 0) + (linux ? 1 : 0);
  const procs = seen > 0 ? seen : win === null || linux === null ? null : 0;
  const feedAge = mtimeAge(path.join(MUSE, "muse_feed_state.json"));
  const errs = museErrors();
  const up = await socialUp();
  const q = queueState(now);

  const problems = [];
  const codes = []; // stable per kind of problem: changing ages/counts must not re-send
  const add = (code, text) => { codes.push(code); problems.push(text); };
  if (procs === 0) add("down", "Muse KHÔNG chạy (pm2 muse-client không online, Windows cũng không có muse_sync.py)");
  if (procs !== null && procs > 1) add("dup", `có ${procs} bản muse_sync.py chạy cùng lúc (dễ đăng trùng)`);
  if (feedAge === null) add("nostate", "không đọc được muse_feed_state.json");
  else if (feedAge > STALE_MS) add("stale", `muse im lặng ${ago(feedAge)} (file trạng thái không cập nhật)`);
  const videoAge = newestVideoAge();
  if (videoAge !== null && videoAge > NO_VIDEO_MS) add("novideo", `Muse không trả video mới đã ${ago(videoAge)} (mở Muse xem có hết lượt hay bị lỗi)`);
  if (museLinuxOnline("post-web") === false) add("postweb", "pm2 post-web không chạy (TikTok sẽ không được đăng)");
  if (errs.length) add("err", `muse_loi.txt có ${errs.length} dòng lỗi: ${errs[0].slice(0, 80)}`);
  if (!up) add("appdown", "app Social (:8788) không trả lời");
  if (!q.ok) add("nodb", `không đọc được hàng đợi Social (${q.err})`);
  else {
    if (q.overdue.length) add("overdue", `${q.overdue.length} lượt đăng quá giờ chưa chạy (${q.overdue.slice(0, 3).join(", ")})`);
    if (q.failed.length) add(`failed:${q.failed.length}`, `${q.failed.length} lượt đăng lỗi (${q.failed.slice(0, 2).join("; ")})`);
    if (!q.next) add("nonext", "hàng đợi không còn lượt đăng nào sắp tới");
  }

  const key = codes.join("|");
  if (key !== st.key || (key && now - st.alertedAt > REPEAT_MS)) {
    if (key) {
      await tg(`🎬 <b>Muse/Social — có vấn đề</b>\n• ${problems.map(esc).join("\n• ")}`);
      st.alertedAt = now;
    } else if (st.key) {
      await tg(`✅ <b>Muse/Social</b> hoạt động bình thường trở lại.`);
    }
    st.key = key;
  }

  // summaries right after the 07:00 / 20:00 VN posting slots (00:00 / 13:00 UTC)
  const vn = new Date(now + 7 * 3_600_000);
  const slot = vn.getUTCHours() === 7 || vn.getUTCHours() === 20 ? vn.toISOString().slice(0, 13) : null;
  if ((slot && st.lastSummary !== slot && vn.getUTCMinutes() >= 25) || ONCE) {
    if (slot) st.lastSummary = slot;
    await tg(
      `🎬 <b>Muse/Social — tóm tắt</b>\n` +
        `muse_sync: ${procs === null ? "không kiểm được" : procs === 1 ? "đang chạy" : procs === 0 ? "KHÔNG chạy" : procs + " bản"} · cập nhật ${feedAge === null ? "?" : ago(feedAge) + " trước"}\n` +
        `App Social: ${up ? "trả lời" : "KHÔNG trả lời"} · đăng 24h: ${q.ok ? `${q.pubOk24} thành công, ${q.pubBad24} khác` : "?"}\n` +
        `Lượt kế tiếp: ${esc(q.ok ? q.next ?? "không có" : "?")}` +
        (problems.length ? `\nVấn đề: ${problems.length}` : "\nKhông có vấn đề."),
    );
  }
  if (!ONCE) save(); // --once must not change what the running monitor remembers
  log(`check: procs=${procs} linux=${linux} win=${win} feedAge=${feedAge === null ? "?" : Math.round(feedAge / 60000) + "m"} up=${up} problems=${problems.length}`);
}

if (TEST_TG) {
  const ok = await tg("🧪 muse-monitor: kiểm tra kênh báo (test)");
  console.log(ok ? "telegram ok" : "telegram failed");
  process.exit(ok ? 0 : 1);
} else if (ONCE) {
  await tick();
} else {
  log("muse-monitor started (every 30 min)");
  await tick().catch((e) => log(`tick error ${e?.message || e}`));
  // align roughly to :25/:55 is not needed; summaries check the VN hour window
  setInterval(() => tick().catch((e) => log(`tick error ${e?.message || e}`)), TICK_MS);
}
