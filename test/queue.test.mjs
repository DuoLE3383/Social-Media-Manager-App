// node --test: hàng đợi đăng bài (lib/queue.mjs) — chống đăng trùng + khung giờ 07:00/20:00 ICT.
// Chạy hoàn toàn trên DB tạm (DATA_DIR) và CLIP_DIR rỗng; mạng bị chặn (fetch ném lỗi), nên
// mọi nhánh đăng thật đều dừng ở remux() ("Chưa có file video") trước khi gọi API nền tảng.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'queue-test-'));
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.CLIP_DIR = path.join(tmp, 'san-sang-empty');
process.env.APP_ORIGIN = 'https://example.invalid';
delete process.env.THREADS_ACCESS_TOKEN;
fs.mkdirSync(process.env.CLIP_DIR, { recursive: true });
const DB_PATH = path.join(process.env.DATA_DIR, 'db.json');

let Q, CLIPS;
const realFetch = globalThis.fetch;
before(async () => {
  globalThis.fetch = async () => { throw new Error('network disabled in tests'); };
  Q = await import('../lib/queue.mjs');
  ({ CLIPS } = await import('../lib/clips-all.mjs'));
});
after(() => { globalThis.fetch = realFetch; fs.rmSync(tmp, { recursive: true, force: true }); });

const ICT = (s) => new Date(`${s}+07:00`).getTime();
const readDB = () => JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
function setDB(patch = {}) {
  fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify({
    statuses: {}, videos: [], audios: [], renders: [], character: null,
    social: { tiktok: null, facebook: null, oauthStates: {} }, publications: [], ...patch,
  }));
}
const SOCIAL = {
  facebook: { pages: [{ id: 'page1', name: 'P', accessToken: 'fake' }] },
  youtube: { refreshToken: 'fake' },
  tiktok: { accessToken: 'fake', expiresAt: Date.now() + 86400_000 },
  oauthStates: {},
};
const AUTO_ALL = Object.fromEntries(['youtube', 'facebook', 'instagram', 'threads', 'tiktok']
  .map((p) => [p, { auto: true, from: '2026-12-01T00:00:00.000Z' }]));
const item = (clip, platform, extra = {}) => ({
  id: `q_${clip}_${platform}`, clip, platform, runAt: Q.runAtOf(CLIPS.find((c) => c.num === clip)),
  status: 'PENDING', attempts: 0, nextTry: null, result: null, error: null, note: null, ...extra,
});
const keyCounts = (queue) => queue.reduce((m, q) => m.set(`${q.clip}:${q.platform}`, (m.get(`${q.clip}:${q.platform}`) || 0) + 1), new Map());

beforeEach(() => setDB());

// ───────────────────────── (b) khung giờ ─────────────────────────

test('mọi clip chỉ ở khung 07:00 hoặc 20:00; ISO = 00:00Z / 13:00Z cùng ngày', () => {
  assert.equal(CLIPS.length, 164);
  for (const c of CLIPS) {
    assert.ok(c.time === '07:00' || c.time === '20:00', `clip ${c.num} time ${c.time}`);
    const iso = Q.runAtOf(c);
    assert.equal(iso, c.time === '07:00' ? `${c.iso}T00:00:00.000Z` : `${c.iso}T13:00:00.000Z`, `clip ${c.num}`);
    const [d, m, y] = c.date.split('/');
    assert.equal(`${y}-${m}-${d}`, c.iso, `clip ${c.num} date/iso lệch`);
  }
});

test('mỗi ngày đúng 2 slot (07:00 + 20:00), ngày liên tiếp, thời điểm tăng dần theo số clip', () => {
  const byDay = new Map();
  for (const c of CLIPS) byDay.set(c.iso, [...(byDay.get(c.iso) || []), c.time]);
  for (const [day, times] of byDay) assert.deepEqual(times.sort(), ['07:00', '20:00'], day);
  const days = [...byDay.keys()].sort();
  for (let i = 1; i < days.length; i++) {
    assert.equal(new Date(days[i]) - new Date(days[i - 1]), 86400_000, `${days[i - 1]} → ${days[i]}`);
  }
  for (let i = 1; i < CLIPS.length; i++) {
    assert.ok(Q.runAtOf(CLIPS[i]) > Q.runAtOf(CLIPS[i - 1]), `clip ${CLIPS[i].num}`);
  }
});

test('qua ngày / qua năm: 07:00 ICT = 00:00Z cùng ngày, 20:00 ICT = 13:00Z; không phụ thuộc TZ máy', () => {
  const oldTZ = process.env.TZ;
  try {
    for (const tz of ['UTC', 'Asia/Ho_Chi_Minh', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      process.env.TZ = tz;
      assert.equal(Q.runAtOf({ iso: '2026-12-31', time: '20:00' }), '2026-12-31T13:00:00.000Z', tz);
      assert.equal(Q.runAtOf({ iso: '2027-01-01', time: '07:00' }), '2027-01-01T00:00:00.000Z', tz);
      assert.equal(Q.runAtOf({ iso: '2027-02-28', time: '20:00' }), '2027-02-28T13:00:00.000Z', tz);
      assert.equal(Q.runAtOf({ iso: '2027-03-01', time: '07:00' }), '2027-03-01T00:00:00.000Z', tz);
    }
  } finally { if (oldTZ === undefined) delete process.env.TZ; else process.env.TZ = oldTZ; }
});

test('buildQueue: runAt của từng mục = runAtOf(clip)', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-01T00:00:00') });
  await Q.buildQueue();
  const q = readDB().queue;
  for (const it of q) assert.equal(it.runAt, Q.runAtOf(CLIPS.find((c) => c.num === it.clip)));
  for (const it of q) assert.match(it.runAt, /T(00|13):00:00\.000Z$/);
});

test('mốc tiếp quản mặc định (cfg.from) được tôn trọng: trước mốc → EXTERNAL, từ mốc → PENDING', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-01T00:00:00') });
  await Q.buildQueue();
  const db = readDB();
  const cfg = Q.queueConfig(db);
  assert.equal(cfg.instagram.from, '2026-12-17T17:00:00.000Z'); // 18/12 00:00 ICT
  assert.equal(cfg.youtube.from, '2026-12-26T17:00:00.000Z');
  for (const it of db.queue) {
    const extDone = (it.platform === 'youtube' && it.clip === 3) || (it.platform === 'threads' && it.clip <= 10);
    const before = it.runAt < cfg[it.platform].from;
    if (extDone) assert.equal(it.status, 'EXTERNAL', `${it.id}`);
    else if (before) { assert.equal(it.status, 'EXTERNAL', it.id); assert.equal(it.note, 'Trước mốc app tiếp quản'); }
    else assert.equal(it.status, 'PENDING', it.id);
  }
  // instagram: clip 1-2 (17/12) ngoài app, clip 3 (18/12 07:00) là bài đầu tiên app lo
  const ig = (n) => db.queue.find((x) => x.clip === n && x.platform === 'instagram').status;
  assert.deepEqual([ig(1), ig(2), ig(3), ig(4)], ['EXTERNAL', 'EXTERNAL', 'PENDING', 'PENDING']);
});

test('mốc tiếp quản tuỳ chỉnh trong db.queueConfig và setQueueConfig đổi mốc qua lại', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-01T00:00:00') });
  setDB({ queueConfig: { facebook: { auto: false, from: new Date(ICT('2026-12-20T07:00:00')).toISOString() } } });
  await Q.buildQueue({ platforms: ['facebook'] });
  const st = () => Object.fromEntries(readDB().queue.filter((x) => x.clip >= 7 && x.clip <= 9).map((x) => [x.clip, x.status]));
  // clip 7 = 20/12 07:00 (đúng mốc → PENDING), clip 6 = 19/12 20:00 (trước mốc)
  assert.equal(readDB().queue.find((x) => x.clip === 6).status, 'EXTERNAL');
  assert.deepEqual(st(), { 7: 'PENDING', 8: 'PENDING', 9: 'PENDING' });
  await Q.setQueueConfig('facebook', { from: new Date(ICT('2026-12-21T07:00:00')).toISOString() });
  assert.deepEqual(st(), { 7: 'EXTERNAL', 8: 'EXTERNAL', 9: 'PENDING' });
  await Q.setQueueConfig('facebook', { from: new Date(ICT('2026-12-20T07:00:00')).toISOString() });
  assert.deepEqual(st(), { 7: 'PENDING', 8: 'PENDING', 9: 'PENDING' });
});

test('tick không đăng mục trước mốc tiếp quản dù đang PENDING (vd. bấm resume tay)', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-18T20:01:00') });
  setDB({ social: SOCIAL, queueConfig: { ...AUTO_ALL, instagram: { auto: true, from: '2026-12-19T00:00:00.000Z' } },
    queue: [item(4, 'instagram')] });
  const r = await Q.tick();
  assert.deepEqual(r.done, []);
  const it = readDB().queue[0];
  assert.equal(it.status, 'PENDING'); assert.equal(it.attempts, 0);
});

test('tick chỉ chạy khi đến giờ slot: 19:59 ICT chưa đăng, 20:00 ICT mới đến hạn', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-18T19:59:00') });
  setDB({ social: SOCIAL, queueConfig: AUTO_ALL, queue: [item(4, 'instagram')],
    publications: [{ id: 'pub_x', clip: 4, platform: 'instagram', status: 'SUCCESS', url: null }] });
  assert.deepEqual((await Q.tick()).done, []);
  t.mock.timers.setTime(ICT('2026-12-18T20:00:00'));
  assert.deepEqual((await Q.tick()).done, [{ id: 'q_4_instagram', ok: true }]);
});

// ───────────────────────── (a) không đăng trùng ─────────────────────────

test('buildQueue idempotent: chạy lại không thêm mục, mỗi clip×nền tảng đúng 1 mục, id duy nhất', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-01T00:00:00') });
  const added1 = await Q.buildQueue();
  assert.equal(added1, CLIPS.length * Q.PLATFORMS.length);
  const added2 = await Q.buildQueue();
  assert.equal(added2, 0);
  const q = readDB().queue;
  assert.equal(q.length, CLIPS.length * Q.PLATFORMS.length);
  assert.ok([...keyCounts(q).values()].every((n) => n === 1));
  assert.equal(new Set(q.map((x) => x.id)).size, q.length);
});

test('buildQueue không ghi đè mục đã có (DONE/FAIL/PAUSED giữ nguyên) và build từng phần rồi toàn bộ không trùng', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-01T00:00:00') });
  setDB({ queue: [item(4, 'instagram', { status: 'DONE', result: { postId: 'x' } }), item(5, 'youtube', { status: 'PAUSED' })] });
  await Q.buildQueue({ platforms: ['instagram'] });
  await Q.buildQueue({ platforms: ['instagram', 'youtube'] });
  await Q.buildQueue();
  const q = readDB().queue;
  assert.ok([...keyCounts(q).values()].every((n) => n === 1));
  assert.equal(q.find((x) => x.id === 'q_4_instagram').status, 'DONE');
  assert.deepEqual(q.find((x) => x.id === 'q_4_instagram').result, { postId: 'x' });
  assert.equal(q.find((x) => x.id === 'q_5_youtube').status, 'PAUSED');
});

test('buildQueue khi đã trễ: slot quá 30 phút → SKIPPED (không đăng bù), slot sắp tới → PENDING', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-18T20:31:00') });
  await Q.buildQueue({ platforms: ['instagram'] });
  const s = (n) => readDB().queue.find((x) => x.clip === n).status;
  assert.equal(s(3), 'SKIPPED'); // 18/12 07:00
  assert.equal(s(4), 'SKIPPED'); // 18/12 20:00, trễ 31 phút
  assert.equal(s(5), 'PENDING'); // 19/12 07:00
});

test('tick: đã có publication SUCCESS cùng clip+nền tảng → DONE (dedup), không đăng lại, không thêm publication', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-18T20:01:00') });
  const pubs = [
    { id: 'pub_manual_fb', clip: 4, platform: 'instagram', status: 'SUCCESS', url: 'https://ig/x' },
    { id: 'pub_manual_yt', clip: 4, platform: 'youtube', status: 'SUCCESS', url: 'https://yt/x' },
  ];
  setDB({ social: SOCIAL, queueConfig: AUTO_ALL, publications: pubs, queue: [item(4, 'instagram'), item(4, 'youtube')] });
  const r = await Q.tick();
  assert.equal(r.done.length, 2);
  assert.ok(r.done.every((d) => d.ok));
  const db = readDB();
  for (const it of db.queue) { assert.equal(it.status, 'DONE'); assert.equal(it.result.dedup, true); }
  assert.equal(db.publications.length, 2);
});

test('tick: bài đăng tay (Threads route ghi SUCCESS + clip dạng số) chặn bài tự động', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-22T07:01:00') });
  process.env.THREADS_ACCESS_TOKEN = 'fake';
  try {
    // đúng hình dạng publication mà app/api/social/publish (platform threads) ghi
    setDB({ social: SOCIAL, queueConfig: AUTO_ALL, queue: [item(11, 'threads')],
      publications: [{ id: 'pub_1_threads', clip: 11, platform: 'threads', target: 'Threads', status: 'SUCCESS', postId: 'p', url: null }] });
    const r = await Q.tick();
    assert.deepEqual(r.done, [{ id: 'q_11_threads', ok: true }]);
    assert.equal(readDB().publications.length, 1);
  } finally { delete process.env.THREADS_ACCESS_TOKEN; }
});

test('tick: publication FAIL trước đó không chặn (được thử lại), nền tảng khác cùng clip không chặn', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-18T20:01:00') });
  setDB({ social: SOCIAL, queueConfig: AUTO_ALL, queue: [item(4, 'instagram')],
    publications: [
      { id: 'a', clip: 4, platform: 'instagram', status: 'FAIL' },
      { id: 'b', clip: 4, platform: 'youtube', status: 'SUCCESS' },
      { id: 'c', clip: 3, platform: 'instagram', status: 'SUCCESS' },
    ] });
  const r = await Q.tick();
  assert.equal(r.done[0].ok, false); // đi tới remux → không có file → lỗi (đúng: không dedup nhầm)
  assert.match(r.done[0].error, /Chưa có file video cho clip 4/);
});

test('retry: lỗi → attempts+1, nextTry +10 phút; không thử lại trước nextTry; 3 lần → FAIL; không ghi publication', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-18T20:01:00') });
  setDB({ social: SOCIAL, queueConfig: AUTO_ALL, queue: [item(4, 'instagram')] });
  await Q.tick();
  let it = readDB().queue[0];
  assert.equal(it.status, 'PENDING'); assert.equal(it.attempts, 1);
  assert.equal(it.nextTry, new Date(ICT('2026-12-18T20:11:00')).toISOString());
  t.mock.timers.setTime(ICT('2026-12-18T20:05:00'));
  assert.deepEqual((await Q.tick()).done, []);
  assert.equal(readDB().queue[0].attempts, 1);
  t.mock.timers.setTime(ICT('2026-12-18T20:11:00'));
  await Q.tick();
  assert.equal(readDB().queue[0].attempts, 2);
  t.mock.timers.setTime(ICT('2026-12-18T20:21:00'));
  await Q.tick();
  it = readDB().queue[0];
  assert.equal(it.attempts, 3); assert.equal(it.status, 'FAIL');
  t.mock.timers.setTime(ICT('2026-12-18T21:00:00'));
  assert.deepEqual((await Q.tick()).done, []);
  assert.equal(readDB().publications.length, 0);
});

test('retry sau khi bài thực ra đã đăng thành công (publication SUCCESS) → dedup, không đăng lại', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-18T20:01:00') });
  // mục FAIL được bấm "retry" (route đặt lại PENDING, attempts 0) trong khi bài đã lên
  setDB({ social: SOCIAL, queueConfig: AUTO_ALL, queue: [item(4, 'instagram', { status: 'PENDING', attempts: 0 })],
    publications: [{ id: 'p', clip: 4, platform: 'instagram', status: 'SUCCESS' }] });
  await Q.tick();
  assert.equal(readDB().queue[0].status, 'DONE');
  assert.equal(readDB().queue[0].result.dedup, true);
});

test('tick không chạy chồng: lần gọi thứ hai khi đang chạy bị bỏ qua', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-18T20:01:00') });
  setDB({ social: SOCIAL, queueConfig: AUTO_ALL, queue: [item(4, 'instagram')],
    publications: [{ id: 'p', clip: 4, platform: 'instagram', status: 'SUCCESS' }] });
  const [a, b] = await Promise.all([Q.tick(), Q.tick()]);
  assert.deepEqual(b, { skipped: 'đang chạy' });
  assert.equal(a.done.length, 1);
});

test('tick chỉ đăng nền tảng bật auto + đã kết nối; mục trễ > 6 giờ → SKIPPED, không đăng bù', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2026-12-19T07:01:00') });
  setDB({ social: { ...SOCIAL, youtube: null }, queueConfig: { ...AUTO_ALL, facebook: { auto: false, from: '2026-12-01T00:00:00.000Z' } },
    queue: [item(5, 'youtube'), item(5, 'facebook'), item(3, 'instagram')] });
  const r = await Q.tick();
  assert.deepEqual(r.done, []);
  const st = Object.fromEntries(readDB().queue.map((x) => [x.id, x.status]));
  assert.deepEqual(st, { q_5_youtube: 'PENDING', q_5_facebook: 'PENDING', q_3_instagram: 'SKIPPED' });
});

// ───────────── lỗi đã biết — để todo, KHÔNG sửa hành vi runtime trong lần này ─────────────

test('TikTok: publication PROCESSING (đăng tay, chưa xử lý xong) phải chặn bài tự động cùng clip', {
  todo: 'BUG: publishOne() chỉ dedup theo status SUCCESS; route đăng tay để TikTok ở PROCESSING tới khi poll xong '
    + '→ tick() vẫn đăng lại clip đó lên TikTok (đăng trùng).',
}, async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: ICT('2027-01-16T07:01:00') });
  const clip = CLIPS.find((c) => Q.runAtOf(c) === new Date(ICT('2027-01-16T07:00:00')).toISOString()).num;
  setDB({ social: SOCIAL, queueConfig: AUTO_ALL, queue: [item(clip, 'tiktok')],
    publications: [{ id: 'm', clip, platform: 'tiktok', status: 'PROCESSING', publishId: 'v_pub_1' }] });
  const r = await Q.tick();
  // mong muốn: không cố đăng (DONE/dedup hoặc chờ), thực tế: đi tới remux/đăng → attempts tăng
  assert.equal(readDB().queue[0].attempts, 0, JSON.stringify(r));
});

test.todo('TikTok tự động: publishOne() ghi publication SUCCESS ngay khi có publish_id (postId = publish_id), '
  + 'trước khi TikTok xử lý xong; nếu TikTok báo FAILED thì app vẫn coi là đã đăng (và GET /api/social/publish không poll lại vì không phải PROCESSING).');

test.todo('Route đăng tay POST /api/social/publish (facebook, tiktok) không kiểm tra publication SUCCESS cùng clip '
  + '→ bấm đăng tay 2 lần (hoặc đăng tay sau khi hàng đợi đã đăng) sẽ đăng trùng; youtube/threads có kiểm tra. '
  + '(Route import next/server + đường dẫn không đuôi nên chưa test trực tiếp bằng node --test.)');

test.todo('Đăng tay và tick() có thể chạy song song: cả hai đọc DB trước khi đăng nên cùng clip có thể lên 2 lần '
  + '(cờ `running` chỉ chống tick chồng tick).');
