// Hàng đợi đăng bài: 100 clip × nền tảng, chạy tự động theo giờ trong lib/clips.json.
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { readDB, writeDB, genPath } from './store.mjs';
import { CLIPS } from './clips-all.mjs';
import { ytUpload } from './social/youtube.mjs';
import { fbPublishPageVideo } from './social/facebook.mjs';
import { tiktokPublishVideo } from './social/tiktok.mjs';
import { igPublishReel, threadsPublishImage, igAccountForPage } from './social/meta.mjs';
import { ensureFreshTikTok, markPosted } from './social/core.mjs';

export const PLATFORMS = ['youtube', 'facebook', 'instagram', 'threads', 'tiktok'];
// Chỉ lấy video từ thư mục con "san-sang": số trong tên file ở thư mục gốc là của series khác,
// không khớp số clip trong clips.json. Đặt ClipNN_*.mp4 vào đây khi đã chắc đúng nội dung clip NN.
const CLIP_DIR = process.env.CLIP_DIR || '/mnt/f/Claude/Dao Ly/san-sang';
const ORIGIN = () => (process.env.APP_ORIGIN || '').replace(/\/$/, '');
const MAX_ATTEMPTS = 3;
// Mục trễ quá mức này sẽ không tự đăng bù (tránh xả một loạt bài khi vừa bật auto).
const MAX_LATE_MS = 6 * 3600_000;

// Mốc app bắt đầu lo từng nền tảng (trước mốc này bài đã được lên lịch ngoài app, rà soát 18/12/2026).
const DEFAULT_FROM = {
  youtube: '2026-12-27T00:00:00+07:00',
  facebook: '2027-01-08T00:00:00+07:00',
  instagram: '2026-12-18T00:00:00+07:00',
  threads: '2026-12-22T00:00:00+07:00',
  tiktok: '2027-01-16T00:00:00+07:00',
};

// { [platform]: { auto, from } } — auto mặc định TẮT, chỉ bật bằng tay trong tab Đăng bài.
export function queueConfig(db = readDB()) {
  const saved = db.queueConfig || {};
  return Object.fromEntries(PLATFORMS.map((p) => [p, {
    auto: saved[p]?.auto === true,
    from: saved[p]?.from || new Date(DEFAULT_FROM[p]).toISOString(),
  }]));
}

export async function setQueueConfig(platform, { auto, from }) {
  if (!PLATFORMS.includes(platform)) throw new Error('Nền tảng không hợp lệ');
  if (from !== undefined && Number.isNaN(new Date(from).getTime())) throw new Error('Mốc thời gian không hợp lệ');
  await writeDB((db) => {
    db.queueConfig = db.queueConfig || {};
    const cur = queueConfig(db)[platform];
    const next = {
      auto: auto === undefined ? cur.auto : auto === true,
      from: from === undefined ? cur.from : new Date(from).toISOString(),
    };
    db.queueConfig[platform] = next;
    // đồng bộ các mục tự sinh theo mốc mới
    for (const q of db.queue || []) {
      if (q.platform !== platform) continue;
      const before = new Date(q.runAt).getTime() < new Date(next.from).getTime();
      if (before && q.status === 'PENDING') { q.status = 'EXTERNAL'; q.note = 'Trước mốc app tiếp quản'; }
      else if (!before && q.status === 'EXTERNAL' && q.note === 'Trước mốc app tiếp quản') { q.status = 'PENDING'; q.note = null; }
    }
  });
}

// Đã lên lịch/đăng ở ngoài app — không đăng trùng.
const EXTERNAL_DONE = [
  { platform: 'youtube', clips: [3] },                       // YouTube clip 03: 19:00 18/12
  { platform: 'threads', clips: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }, // Threads đã lên lịch tới clip 10
];

export const runAtOf = (c) => new Date(`${c.iso}T${c.time}:00+07:00`).toISOString();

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
    const cfg = queueConfig(db);
    db.queue = db.queue || [];
    const have = new Set(db.queue.map((q) => `${q.clip}:${q.platform}`));
    // Series 2 đổi lịch (2 clip/ngày thêm, từ 20/12/2026): cập nhật giờ cho mục chưa chạy.
    for (const q of db.queue) {
      if (q.clip <= 100 || !['PENDING', 'EXTERNAL', 'SKIPPED'].includes(q.status)) continue;
      const c = CLIPS.find((x) => x.num === q.clip);
      if (!c) continue;
      q.runAt = runAtOf(c);
      if (q.platform === 'tiktok' || q.platform === 'youtube') { q.status = 'EXTERNAL'; q.note = 'Series 2: đăng bằng client web / đăng tay'; }
      else if (q.status !== 'PENDING' && new Date(q.runAt).getTime() > now) { q.status = 'PENDING'; q.note = null; }
    }
    for (const c of CLIPS) {
      for (const platform of platforms) {
        const key = `${c.num}:${platform}`;
        if (have.has(key)) continue;
        const ext = EXTERNAL_DONE.find((e) => e.platform === platform && e.clips.includes(c.num));
        const runAt = runAtOf(c);
        let status = 'PENDING';
        let note = null;
        if (ext) { status = 'EXTERNAL'; note = 'Đã lên lịch/đăng ngoài app'; }
        else if (c.num > 100 && (platform === 'tiktok' || platform === 'youtube')) { status = 'EXTERNAL'; note = 'Series 2: đăng bằng client web / đăng tay'; }
        else if (c.num <= 100 && new Date(runAt).getTime() < new Date(cfg[platform].from).getTime()) { status = 'EXTERNAL'; note = 'Trước mốc app tiếp quản'; }
        else if (new Date(runAt).getTime() < now - 30 * 60_000) { status = 'SKIPPED'; note = 'Quá giờ khi tạo hàng đợi'; }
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

// Khung hình làm ảnh cho Threads (JPEG, lấy ở giây thứ 1).
export async function frameJpeg(num) {
  const out = genPath('queue', `clip${String(num).padStart(2, '0')}.jpg`);
  if (fs.existsSync(out) && fs.statSync(out).size > 1000) return out;
  const video = await remux(num);
  const tmp = out + '.tmp.jpg';
  await run('ffmpeg', ['-y', '-v', 'error', '-ss', '1', '-i', video, '-frames:v', '1', '-q:v', '2', tmp]);
  if (!fs.existsSync(tmp)) await run('ffmpeg', ['-y', '-v', 'error', '-i', video, '-frames:v', '1', '-q:v', '2', tmp]);
  fs.renameSync(tmp, out);
  return out;
}

// Đăng Threads: ảnh + caption (không đăng video).
export async function postThreadsImage(num, text) {
  const token = process.env.THREADS_ACCESS_TOKEN;
  if (!token) throw new Error('Chưa có THREADS_ACCESS_TOKEN trong .env');
  if (!ORIGIN()) throw new Error('Chưa đặt APP_ORIGIN trong .env (Threads cần URL ảnh công khai)');
  const jpg = await frameJpeg(num);
  return threadsPublishImage({ token, imageUrl: `${ORIGIN()}/api/files/queue/${path.basename(jpg)}`, text });
}

const captionOf = (c) => `${c.caption}`.slice(0, 2200);
const clipOf = (n) => CLIPS.find((c) => c.num === n);

async function publishOne(item) {
  const c = clipOf(item.clip);
  const db = readDB();
  const dup = db.publications.find((p) => p.clip === item.clip && p.platform === item.platform && p.status === 'SUCCESS');
  if (dup) return { dedup: true, url: dup.url };
  if (item.platform === 'threads') {
    const caption = captionOf(c).slice(0, 500);
    const postId = await postThreadsImage(item.clip, caption);
    await writeDB((d) => {
      d.publications.unshift({
        id: `pub_${Date.now()}_threads`, clip: item.clip, platform: 'threads', target: 'Threads',
        status: 'SUCCESS', postId, url: null, caption, createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      markPosted(d, item.clip, 'threads', postId);
    });
    return { postId };
  }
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
    const cfg = queueConfig();
    const now = Date.now();
    // Quá trễ: đánh dấu bỏ qua thay vì đăng bù hàng loạt.
    await writeDB((d) => {
      for (const q of d.queue || []) {
        if (q.status === 'PENDING' && new Date(q.runAt).getTime() < now - MAX_LATE_MS && !q.attempts && !q.manual) {
          q.status = 'SKIPPED'; q.note = 'Trễ hơn 6 giờ, không tự đăng bù';
        }
      }
    });
    const due = (readDB().queue || [])
      .filter((q) => q.status === 'PENDING' && en[q.platform] && cfg[q.platform].auto
        && (q.clip > 100 || new Date(q.runAt).getTime() >= new Date(cfg[q.platform].from).getTime())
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
  return { total: q.length, by, enabled: enabledPlatforms(), config: queueConfig(), items: q };
}

let started = false;
export function startScheduler() {
  if (started) return;
  started = true;
  buildQueue().catch(() => {});   // tự thêm clip mới (series 2) vào hàng đợi, không đụng mục đã có
  setInterval(() => { tick().catch(() => {}); }, 60_000);
}
