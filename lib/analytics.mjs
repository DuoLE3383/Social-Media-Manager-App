// Phân tích hiệu quả: gom số liệu theo clip × nền tảng, so theo loại nội dung, khung giờ, series, độ dài.
import { readDB, writeDB } from './store.mjs';
import { CLIPS, SERIES_NAMES } from './clips-all.mjs';
import { BENCHMARKS } from './benchmarks.mjs';

const PLATFORMS = ['youtube', 'facebook', 'instagram', 'threads', 'tiktok'];
const num = (v) => { const n = Number(String(v ?? '').replace(/[.,\s]/g, '')); return Number.isFinite(n) ? n : 0; };

export async function saveMetric({ clip, platform, views, likes, comments, shares, saves, follows }) {
  clip = Number(clip);
  if (!CLIPS.some((c) => c.num === clip)) throw new Error(`Không có clip ${clip}`);
  if (!PLATFORMS.includes(platform)) throw new Error(`Nền tảng không hợp lệ: ${platform}`);
  await writeDB((db) => {
    db.metrics = db.metrics || {};
    db.metrics[`${clip}:${platform}`] = {
      views: num(views), likes: num(likes), comments: num(comments), shares: num(shares),
      saves: num(saves), follows: num(follows), updatedAt: new Date().toISOString(),
    };
  });
}

// Dán nhiều dòng: clip,nền tảng,views,likes,comments,shares,saves,follows (phân tách bằng , ; hoặc tab)
export async function saveBulk(text) {
  let ok = 0; const bad = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const p = line.split(/[,;\t]/).map((x) => x.trim());
    if (!p[0] || /^clip/i.test(p[0])) continue;
    try {
      await saveMetric({ clip: p[0], platform: (p[1] || '').toLowerCase(), views: p[2], likes: p[3], comments: p[4], shares: p[5], saves: p[6], follows: p[7] });
      ok++;
    } catch (e) { bad.push(`${line.slice(0, 40)}: ${e.message}`); }
  }
  return { ok, bad };
}

const agg = (rows) => {
  const views = rows.reduce((s, r) => s + r.views, 0);
  const eng = rows.reduce((s, r) => s + r.eng, 0);
  return { n: rows.length, views, eng, avgViews: rows.length ? Math.round(views / rows.length) : 0, er: views > 0 ? +(eng / views * 100).toFixed(2) : null };
};
const group = (rows, keyFn) => {
  const m = new Map();
  for (const r of rows) { const k = keyFn(r); if (k == null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return [...m.entries()].map(([k, v]) => ({ key: k, ...agg(v) })).sort((a, b) => String(a.key).localeCompare(String(b.key), 'vi'));
};

function insights(dims, rows) {
  const out = [];
  if (rows.length < 10) {
    out.push(`Mới có ${rows.length} dòng số liệu. Nhập views, likes, bình luận, chia sẻ cho ít nhất 10 clip để phân tích có ý nghĩa.`);
    return out;
  }
  for (const [label, list] of dims) {
    const ok = list.filter((g) => g.n >= 3 && g.er != null);
    if (ok.length < 2) continue;
    const best = [...ok].sort((a, b) => b.er - a.er)[0];
    const worst = [...ok].sort((a, b) => a.er - b.er)[0];
    if (best.er > worst.er * 1.2) out.push(`${label}: "${best.key}" tương tác ${best.er}% so với "${worst.key}" ${worst.er}%. Nên làm nhiều "${best.key}" hơn.`);
  }
  if (!out.length) out.push('Các nhóm nội dung đang cho kết quả gần nhau, chưa có khác biệt rõ để đổi hướng.');
  return out;
}

export function analyze() {
  const db = readDB();
  const queue = db.queue || [];
  const M = db.metrics || {};
  const byNum = Object.fromEntries(CLIPS.map((c) => [c.num, c]));

  // Tiến độ đăng theo nền tảng
  const pipeline = PLATFORMS.map((p) => {
    const items = queue.filter((q) => q.platform === p);
    const cnt = (s) => items.filter((q) => q.status === s).length;
    const next = items.filter((q) => q.status === 'PENDING' && new Date(q.runAt) > new Date()).sort((a, b) => a.runAt.localeCompare(b.runAt))[0];
    return { platform: p, total: items.length, done: cnt('DONE'), external: cnt('EXTERNAL'), pending: cnt('PENDING'), fail: cnt('FAIL'), skipped: cnt('SKIPPED'),
      next: next ? { clip: next.clip, runAt: next.runAt } : null };
  });

  const rows = Object.entries(M).map(([k, m]) => {
    const [clip, platform] = k.split(':'); const c = byNum[clip] || {};
    const eng = (m.likes || 0) + (m.comments || 0) + (m.shares || 0) + (m.saves || 0);
    return { clip: +clip, platform, ...m, eng, er: m.views > 0 ? +(eng / m.views * 100).toFixed(2) : null,
      type: c.type, time: c.time, series: c.series, words: c.words, title: c.title };
  });

  const byPlatform = PLATFORMS.map((p) => ({ platform: p, ...agg(rows.filter((r) => r.platform === p)), benchmark: BENCHMARKS.er[p] ?? null }));
  const byType = group(rows, (r) => r.type);
  const bySlot = group(rows, (r) => r.time);
  const bySeries = group(rows, (r) => (r.series ? `${r.series}. ${SERIES_NAMES[r.series - 1] || ''}` : null));
  const byWords = group(rows, (r) => (r.words == null ? null : r.words <= 40 ? '≤40 từ' : r.words <= 45 ? '41–45 từ' : '46+ từ'));
  const ranked = rows.filter((r) => r.er != null && r.views >= 50).sort((a, b) => b.er - a.er);

  return {
    updatedAt: new Date().toISOString(), totalClips: CLIPS.length, pipeline,
    metricRows: rows.length, byPlatform, byType, bySlot, bySeries, byWords,
    top: ranked.slice(0, 5), bottom: ranked.slice(-5).reverse(),
    insights: insights([['Loại nội dung', byType], ['Khung giờ', bySlot], ['Độ dài kịch bản', byWords], ['Series', bySeries]], rows),
    benchmarks: BENCHMARKS,
    rows: rows.sort((a, b) => a.clip - b.clip || a.platform.localeCompare(b.platform)),
  };
}
