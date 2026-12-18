// Báo cáo tổng kết mỗi 8 giờ. Chỉ ĐỌC: không đăng, không sửa db.json.
// Chạy từ gốc repo: node --env-file=.env scripts/report8h.mjs  → data/reports/<thời điểm>.md
import fs from 'fs';
import path from 'path';
import { readDB } from '../lib/store.mjs';
import { queueConfig, clipFile, PLATFORMS } from '../lib/queue.mjs';
import { igAccountForPage } from '../lib/social/meta.mjs';

const FB = 'https://graph.facebook.com/v23.0';
const TH = 'https://graph.threads.net/v1.0';
const DIR = path.join('data', 'reports');
// Bot Telegram: lấy từ env, hoặc chỉ đúng 3 biến TELEGRAM_* trong file TELEGRAM_ENV_FILE
// (dùng chung bot giám sát sẵn có, không chép token sang repo này).
function telegramConfig() {
  const cfg = {};
  let file = '';
  try { file = fs.readFileSync(process.env.TELEGRAM_ENV_FILE || '/home/duong/Elliot/.env', 'utf-8'); } catch { /* không có file */ }
  for (const k of ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'TELEGRAM_API_BASE']) {
    const m = file.match(new RegExp(`^${k}=(.*)$`, 'm'));
    // bỏ chú thích cuối dòng và dấu nháy
    cfg[k] = process.env[k] || (m ? m[1].replace(/\s+#.*$/, '').trim().replace(/^["']|["']$/g, '') : '');
  }
  return cfg;
}

async function sendTelegram(body) {
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chatId, TELEGRAM_API_BASE: base } = telegramConfig();
  if (!token || !chatId) return console.error('[telegram] chưa cấu hình bot');
  // giá trị mẫu trong .env (có <...>) không phải URL thật → dùng API gốc
  const root = /^https?:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[\w./-]*)?$/.test(base) ? base : 'https://api.telegram.org';
  const url = `${root.replace(/\/$/, '')}/bot${token}/sendMessage`;
  for (let i = 1; i <= 3; i += 1) {
    try {
      const res = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: body.slice(0, 4000) }), signal: AbortSignal.timeout(20_000),
      });
      const j = await res.json().catch(() => ({}));
      if (j.ok) return console.log('[telegram] đã gửi');
      console.error(`[telegram] lỗi ${res.status}: ${j.description || ''}`);
    } catch (e) {
      console.error(`[telegram] lỗi mạng lần ${i}: ${e.cause?.code || e.name}`);
    }
    await new Promise((r) => setTimeout(r, 3000 * i));
  }
}

const vn = (d) => new Date(d).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });

// Lỗi chỉ giữ message của API, không bao giờ in URL (URL chứa token).
async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error?.message || `HTTP ${res.status}`);
  return j;
}

async function facebook(db) {
  const page = db.social?.facebook?.pages?.[0];
  if (!page) return null;
  const t = encodeURIComponent(page.accessToken);
  const info = await get(`${FB}/${page.id}?fields=followers_count&access_token=${t}`);
  const v = await get(`${FB}/${page.id}/videos?fields=created_time,views,likes.summary(true),comments.summary(true)&limit=25&access_token=${t}`);
  return {
    followers: info.followers_count,
    posts: (v.data || []).map((p) => ({ at: p.created_time, views: p.views || 0, likes: p.likes?.summary?.total_count || 0, comments: p.comments?.summary?.total_count || 0 })),
  };
}

async function instagram(db) {
  const page = db.social?.facebook?.pages?.[0];
  if (!page) return null;
  const t = encodeURIComponent(page.accessToken);
  const id = await igAccountForPage(page);
  const info = await get(`${FB}/${id}?fields=followers_count&access_token=${t}`);
  const m = await get(`${FB}/${id}/media?fields=timestamp,like_count,comments_count&limit=10&access_token=${t}`);
  return {
    followers: info.followers_count,
    posts: (m.data || []).map((p) => ({ at: p.timestamp, likes: p.like_count || 0, comments: p.comments_count || 0 })),
  };
}

async function threads() {
  const token = process.env.THREADS_ACCESS_TOKEN;
  if (!token) return null;
  const t = encodeURIComponent(token);
  const list = await get(`${TH}/me/threads?fields=id,timestamp&limit=10&access_token=${t}`);
  const posts = [];
  for (const p of list.data || []) {
    const ins = await get(`${TH}/${p.id}/insights?metric=views,likes,replies,reposts,quotes&access_token=${t}`);
    const o = Object.fromEntries((ins.data || []).map((x) => [x.name, x.values?.[0]?.value ?? 0]));
    posts.push({ at: p.timestamp, views: o.views || 0, likes: o.likes || 0, comments: o.replies || 0, shares: (o.reposts || 0) + (o.quotes || 0) });
  }
  return { posts };
}

const sum = (posts, k) => posts.reduce((s, p) => s + (p[k] || 0), 0);

const db = readDB();
const cfg = queueConfig(db);
const queue = db.queue || [];
const now = Date.now();
const H = 3600_000;
fs.mkdirSync(DIR, { recursive: true });
const snapFile = path.join(DIR, 'last.json');
let prev = null;
try { prev = JSON.parse(fs.readFileSync(snapFile, 'utf-8')); } catch { /* lần đầu */ }
const snap = { at: new Date().toISOString(), totals: {} };

const out = [`# Tổng kết ${vn(now)}`, ''];
if (prev) out.push(`So với báo cáo trước (${vn(prev.at)}).`, '');
out.push('## Hàng đợi', '', '| Nền tảng | Tự đăng | Đăng 8h qua | Đã đăng qua app | Chờ | Lỗi | Bỏ qua | Đến hạn 8h tới | Bài kế tiếp |', '|---|---|---|---|---|---|---|---|---|');
const problems = [];
const chat = [`📊 Social: tổng kết ${vn(now)}`, ''];
for (const p of PLATFORMS) {
  const q = queue.filter((i) => i.platform === p);
  const n = (s) => q.filter((i) => i.status === s).length;
  const recent = q.filter((i) => i.status === 'DONE' && now - new Date(i.finishedAt || i.runAt).getTime() < 8 * H).length;
  const pending = q.filter((i) => i.status === 'PENDING').sort((a, b) => a.runAt.localeCompare(b.runAt));
  const due = pending.filter((i) => new Date(i.runAt).getTime() <= now + 8 * H).length;
  const next = pending[0] ? `clip ${pending[0].clip}, ${vn(pending[0].runAt)}` : '-';
  out.push(`| ${p} | ${cfg[p].auto ? 'bật' : 'TẮT'} | ${recent} | ${n('DONE')} | ${n('PENDING')} | ${n('FAIL')} | ${n('SKIPPED')} | ${due} | ${next} |`);
  chat.push(`${p}: ${cfg[p].auto ? 'bật' : 'TẮT'} | đăng 8h qua ${recent} | chờ ${n('PENDING')}${n('FAIL') ? ` | lỗi ${n('FAIL')}` : ''}${n('SKIPPED') ? ` | bỏ qua ${n('SKIPPED')}` : ''}${due ? ` | 8h tới ${due}` : ''}`);
  for (const i of q.filter((x) => x.status === 'FAIL' || (x.status === 'PENDING' && x.error))) {
    problems.push(`${p} clip ${i.clip}: ${String(i.error || '').replace(/access_token=[^&\s]+/g, 'access_token=***').slice(0, 160)}`);
  }
}
const soon = queue.filter((i) => i.status === 'PENDING' && new Date(i.runAt).getTime() < now + 7 * 24 * H);
const missing = [...new Set(soon.filter((i) => !clipFile(i.clip)).map((i) => i.clip))];
const later = queue.filter((i) => i.status === 'PENDING' && !clipFile(i.clip)).sort((a, b) => a.runAt.localeCompare(b.runAt))[0];
out.push('', '## Cần chú ý', '');
if (problems.length) out.push(...problems.slice(0, 15).map((s) => `- Lỗi đăng ${s}`));
if (missing.length) out.push(`- Thiếu file video cho clip sắp đăng trong 7 ngày: ${missing.join(', ')}`);
if (later) out.push(`- Video đầu tiên còn thiếu: clip ${later.clip}, đến hạn ${vn(later.runAt)}`);
if (!problems.length && !missing.length) out.push('- Không có bài lỗi; đủ video cho 7 ngày tới.');

const notes = out.slice(out.indexOf('## Cần chú ý') + 2);
chat.push('', '⚠️ Cần chú ý', ...notes);
const sectionStart = out.length + 3;
out.push('', '## Từng nền tảng', '');
for (const [name, load] of [['facebook', () => facebook(db)], ['instagram', () => instagram(db)], ['threads', threads]]) {
  try {
    const r = await load();
    if (!r) { out.push(`### ${name}`, 'Chưa kết nối.', ''); continue; }
    const t = { followers: r.followers, views: sum(r.posts, 'views'), likes: sum(r.posts, 'likes'), comments: sum(r.posts, 'comments') };
    snap.totals[name] = t;
    const d = (k) => (prev?.totals?.[name]?.[k] != null && t[k] != null ? ` (${t[k] - prev.totals[name][k] >= 0 ? '+' : ''}${t[k] - prev.totals[name][k]})` : '');
    out.push(`### ${name}`);
    if (t.followers != null) out.push(`- Người theo dõi: ${t.followers}${d('followers')}`);
    out.push(`- ${r.posts.length} bài gần nhất: ${name === 'instagram' ? '' : `${t.views} lượt xem${d('views')}, `}${t.likes} thích${d('likes')}, ${t.comments} bình luận${d('comments')}`);
    const best = [...r.posts].sort((a, b) => ((b.views || 0) + 20 * (b.likes + b.comments)) - ((a.views || 0) + 20 * (a.likes + a.comments)))[0];
    if (best) out.push(`- Bài tốt nhất: đăng ${vn(best.at)}${best.views != null ? `, ${best.views} xem` : ''}, ${best.likes} thích, ${best.comments} bình luận`);
    out.push('');
  } catch (e) {
    out.push(`### ${name}`, `Không đọc được số liệu: ${String(e.message).slice(0, 200)}`, '');
  }
}
// YouTube, TikTok không đọc được qua API: tác vụ của Claude đọc Studio trên web rồi ghi data/reports/web.json.
let web = {};
try { web = JSON.parse(fs.readFileSync(path.join(DIR, 'web.json'), 'utf-8')); } catch { /* chưa có */ }
const LABELS = { views: 'lượt xem', watchHours: 'giờ xem', likes: 'thích', comments: 'bình luận', shares: 'chia sẻ' };
for (const name of ['youtube', 'tiktok']) {
  const w = web[name];
  out.push(`### ${name}`);
  if (!w) { out.push('Chưa có số liệu đọc từ web.', ''); continue; }
  snap.totals[name] = w;
  const d = (k) => {
    const before = prev?.totals?.[name]?.[k];
    if (before == null || w[k] == null) return '';
    const diff = Math.round((w[k] - before) * 10) / 10;
    return ` (${diff >= 0 ? '+' : ''}${diff})`;
  };
  const old = now - new Date(w.at).getTime() > 9 * H ? ' ⚠️ số cũ' : '';
  out.push(`- Đọc từ web lúc ${vn(w.at)}${old}${w.account ? `, tài khoản ${w.account}` : ''}`);
  if (w.followers != null) out.push(`- Người theo dõi: ${w.followers}${d('followers')}`);
  const parts = Object.entries(LABELS).filter(([k]) => w[k] != null).map(([k, label]) => `${w[k]} ${label}${d(k)}`);
  if (parts.length) out.push(`- ${w.period || 'Gần đây'}: ${parts.join(', ')}`);
  out.push('');
}

chat.push('', '📈 Từng nền tảng', ...out.slice(sectionStart).map((l) => l.replace(/^### /, '• ')).filter(Boolean));
const text = out.join('\n');
const stamp = new Date(now + 7 * H).toISOString().slice(0, 16).replace(/[T:]/g, '-');
fs.writeFileSync(path.join(DIR, `${stamp}.md`), text);
fs.writeFileSync(path.join(DIR, 'moi-nhat.md'), text);
fs.writeFileSync(snapFile, JSON.stringify(snap));
console.log(text);
await sendTelegram(chat.join('\n'));
