// Hàng đợi đăng bài: 100 clip × nền tảng, chạy tự động theo giờ trong lib/clips.json.
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { readDB, writeDB, genPath } from './store.mjs';
import clipsData from './clips.json' with { type: 'json' };
import { ytUpload } from './social/youtube.mjs';
import { fbPublishPageVideo } from './social/facebook.mjs';
import { tiktokPublishVideo } from './social/tiktok.mjs';
import { igPublishReel, threadsPublishVideo, igAccountForPage } from './social/meta.mjs';
import { ensureFreshTikTok, markPosted } from './social/core.mjs';

export const PLATFORMS = ['youtube', 'facebook', 'instagram', 'threads', 'tiktok'];
const CLIP_DIR = process.env.CLIP_DIR || '/mnt/c/Users/Duo/Videos/Dao Ly';
const ORIGIN = () => (process.env.APP_ORIGIN || '').replace(/\/$/, '');
const MAX_ATTEMPTS = 3;

// Đã lên lịch/đăng ở ngoài app — không đăng trùng.
const EXTERNAL_DONE = [
  { platform: 'youtube', clips: [3] },                       // YouTube clip 03: 19:00 18/12
  { platform: 'threads', clips: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }, // Threads đã lên lịch tới clip 10
];

const runAtOf = (c) => new Date(`${c.iso}T${c.time}:00+07:00`).toISOString();

export function clipFile(num) {
  const n = String(num).padStart(2, '0');
  const re = new RegExp(`^Clip${n}_.*\\.mp4$`, 'i');
  let dirs;
  try { dirs = fs.readdirSync(CLIP_DIR, { withFileTypes: true }); } catch { return null; }
  for (const d of dirs) {
    if (d.isFile() && re.test(d.name)) return path.join(CLIP_DIR, d.name);
    if (d.isDirectory()) {
      try {
        const f = fs.readdirSync(path.join(CLIP_DIR, d.name)).find((x) => re.test(x));
        if (f) return path.join(CLIP_DIR, d.name, f);
      } catch { /* bỏ qua */ }
    }
  }
  return null;
}

const run = (cmd, args) => new Promise((res, rej) =>
  execFile(cmd, args, { maxBuffer: 1 << 24 }, (e, so, se) => (e ? rej(new Error(String(se).slice(-400) || e.message)) : res(so))));

// MP4 từ MediaRecorder là fragmented → remux sang MP4 thường, moov ở đầu file (faststart).
// Nếu copy lỗi thì mã hoá lại H.264/AAC.
export async function remux(num) {
  const out = genPath('queue', `clip${String(num).padStart(2, '0')}.mp4`);
  if (fs.existsSync(out) && fs.statSync(out).size > 10_000) return out;
  const src = clipFile(num);
  if (!src) throw new Error(`Chưa có file video cho clip ${num} trong ${CLIP_DIR}`);
  const tmp = out + '.tmp.mp4';
  try {
    await run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-c', 'copy', '-movflags', '+faststart', tmp]);
  } catch {
    await run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', tmp]);
  }
  fs.renameSync(tmp, out);
  return out;
}

export function enabledPlatforms(db = readDB()) {
  const s = db.social || {};
  return {
    youtube: !!s.youtube?.refreshToken,
    facebook: !!s.facebook?.pages?.length,
    instagram: !!s.facebook?.pages?.length,
    threads: !!process.env.THREADS_ACCESS_TOKEN,
    tiktok: !!s.tiktok,
  };
}

// Tạo hàng đợi (idempotent): không xoá, không ghi đè mục đã có.
export async function buildQueue({ platforms = PLATFORMS } = {}) {
  let added = 0;
  const now = Date.now();
  await writeDB((db) => {
    db.queue = db.queue || [];
    const have = new Set(db.queue.map((q) => `${q.clip}:${q.platform}`));
    for (const c of clipsData.clips) {
      for (const platform of platforms) {
        const key = `${c.num}:${platform}`;
        if (have.has(key)) continue;
        const ext = EXTERNAL_DONE.find((e) => e.platform === platform && e.clips.includes(c.num));
        const runAt = runAtOf(c);
        let status = 'PENDING';
        let note = null;
        if (ext) { status = 'EXTERNAL'; note = 'Đã lên lịch/đăng ngoài app'; }
        // Giờ đã qua: chỉ clip 03 Facebook/Instagram (chưa đăng) được chạy bù ngay
        else if (new Date(runAt).getTime() < now - 30 * 60_000) {
          if (c.num === 3 && ['facebook', 'instagram'].includes(platform)) note = 'Chạy bù ngay';
          else { status = 'SKIPPED'; note = 'Quá giờ khi tạo hàng đợi'; }
        }
        db.queue.push({
          id: `q_${c.num}_${platform}`, clip: c.num, platform, runAt, status, attempts: 0,
          nextTry: null, result: null, error: null, note,
        });
        added++;
      }
    }
  });
  return added;
}

const captionOf = (c) => `${c.caption}`.slice(0, 2200);
const clipOf = (n) => clipsData.clips.find((c) => c.num === n);

async function publishOne(item) {
  const c = clipOf(item.clip);
  const db = readDB();
  const dup = db.publications.find((p) => p.clip === item.clip && p.platform === item.platform && p.status === 'SUCCESS');
  if (dup) return { dedup: true, url: dup.url };
  const file = await remux(item.clip);
  const rel = `queue/${path.basename(file)}`;
  const videoUrl = `${ORIGIN()}/api/files/${rel}`;
  const caption = captionOf(c);
  const s = db.social || {};
  let r = {};
  if (item.platform === 'youtube') {
    const v = await ytUpload({
      refreshToken: s.youtube.refreshToken, bytes: fs.readFileSync(file), mime: 'video/mp4',
      title: `${c.title} #Shorts`.slice(0, 100), description: caption, publishAt: null,
    });
    r = { postId: v.id, url: `https://youtube.com/shorts/${v.id}` };
  } else if (item.platform === 'facebook') {
    const page = s.facebook.pages[0];
    const id = await fbPublishPageVideo({ pageAccessToken: page.accessToken, pageId: page.id, videoUrl, description: caption });
    r = { postId: id, url: `https://www.facebook.com/${page.id}/videos/${id}` };
  } else if (item.platform === 'instagram') {
    const page = s.facebook.pages[0];
    const ig = await igAccountForPage(page);
    r = { postId: await igPublishReel({ igUserId: ig, token: page.accessToken, videoUrl, caption }) };
  } else if (item.platform === 'threads') {
    r = { postId: await threadsPublishVideo({ token: process.env.THREADS_ACCESS_TOKEN, videoUrl, text: caption }) };
  } else if (item.platform === 'tiktok') {
    const conn = await ensureFreshTikTok(readDB(), writeDB);
    r = { postId: await tiktokPublishVideo({ accessToken: conn.accessToken, videoUrl, caption,
      privacyLevel: process.env.TIKTOK_PRIVACY || 'SELF_ONLY' }) };
  }
  await writeDB((d) => {
    d.publications.unshift({
      id: `pub_${Date.now()}_${item.platform}`, clip: item.clip, platform: item.platform, target: item.platform,
      status: 'SUCCESS', postId: r.postId, url: r.url || null, caption, createdAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
    });
    markPosted(d, item.clip, item.platform, r.postId);
  });
  return r;
}

let running = false;
// Chạy các mục đến hạn. Gọi mỗi phút bởi instrumentation.js hoặc tay qua /api/queue.
export async function tick({ max = 3 } = {}) {
  if (running) return { skipped: 'đang chạy' };
  running = true;
  const done = [];
  try {
    const en = enabledPlatforms();
    const now = Date.now();
    const due = (readDB().queue || [])
      .filter((q) => q.status === 'PENDING' && en[q.platform]
        && new Date(q.runAt).getTime() <= now && (!q.nextTry || new Date(q.nextTry).getTime() <= now))
      .sort((a, b) => a.runAt.localeCompare(b.runAt)).slice(0, max);
    for (const item of due) {
      try {
        const r = await publishOne(item);
        await writeDB((d) => { const q = d.queue.find((x) => x.id === item.id); q.status = 'DONE'; q.result = r; q.error = null; q.finishedAt = new Date().toISOString(); });
        done.push({ id: item.id, ok: true });
      } catch (e) {
        await writeDB((d) => {
          const q = d.queue.find((x) => x.id === item.id);
          q.attempts += 1; q.error = String(e.message || e).slice(0, 500);
          if (q.attempts >= MAX_ATTEMPTS) q.status = 'FAIL';
          else q.nextTry = new Date(Date.now() + 10 * 60_000).toISOString();
        });
        done.push({ id: item.id, ok: false, error: String(e.message || e).slice(0, 200) });
      }
    }
  } finally { running = false; }
  return { done };
}

export function summary() {
  const q = readDB().queue || [];
  const by = {};
  for (const i of q) { by[i.platform] = by[i.platform] || {}; by[i.platform][i.status] = (by[i.platform][i.status] || 0) + 1; }
  return { total: q.length, by, enabled: enabledPlatforms(), items: q };
}

let started = false;
export function startScheduler() {
  if (started) return;
  started = true;
  setInterval(() => { tick().catch(() => {}); }, 60_000);
}
