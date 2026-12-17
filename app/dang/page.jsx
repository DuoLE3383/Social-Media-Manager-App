'use client';
import { useEffect, useState } from 'react';

const PF = [['youtube', 'YouTube'], ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['threads', 'Threads'], ['tiktok', 'TikTok']];
const ICON = { DONE: '✅', PENDING: '🕒', EXTERNAL: '📌', SKIPPED: '➖', FAIL: '❌', PAUSED: '⏸' };
const day = (iso) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10);

const box = { display: 'block', width: '100%', marginTop: 6, marginBottom: 14, padding: 10, borderRadius: 8, border: '1px solid #444', background: '#111', color: '#eee' };

function QueuePanel() {
  const [q, setQ] = useState(null);
  const [note, setNote] = useState('');
  const load = () => fetch('/api/queue').then((r) => r.json()).then(setQ).catch(() => {});
  useEffect(() => { load(); }, []);
  const act = async (action) => {
    setNote('Đang chạy…');
    const d = await fetch('/api/queue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) }).then((r) => r.json());
    setNote(JSON.stringify(d).slice(0, 300)); load();
  };
  const btn = { padding: '8px 12px', borderRadius: 8, border: 0, background: '#2b6cb0', color: '#fff', cursor: 'pointer', marginRight: 8 };
  const config = async (platform, patch) => {
    const label = PF.find((x) => x[0] === platform)[1];
    if (patch.auto === true && !window.confirm(`Bật tự đăng ${label} từ ${day(q.config[platform].from)}? App sẽ đăng thật khi tới giờ. Hãy chắc là sau mốc này chưa có bài nào lên lịch sẵn bên ${label}.`)) return;
    const r = await fetch('/api/queue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'config', platform, ...patch }) });
    const d = await r.json();
    if (!r.ok) { setNote(d.error); return; }
    setNote(''); setQ(d);
  };
  const clips = [...new Set((q?.items || []).map((i) => i.clip))].sort((a, b) => a - b);
  const cell = {};
  for (const i of q?.items || []) cell[`${i.clip}:${i.platform}`] = i;
  const next = (q?.items || []).filter((i) => i.status === 'PENDING').sort((a, b) => a.runAt.localeCompare(b.runAt)).slice(0, 8);
  const bad = (q?.items || []).filter((i) => i.status === 'FAIL' || i.error).slice(0, 5);
  return (
    <section style={{ marginTop: 36, paddingTop: 20, borderTop: '1px solid #444' }}>
      <h2 style={{ fontSize: 18, marginBottom: 10 }}>Hàng đợi 100 clip (tự đăng theo giờ)</h2>
      {q && <p style={{ fontSize: 14, marginBottom: 10 }}>Kết nối: {Object.entries(q.enabled).map(([k, v]) => `${k} ${v ? '✓' : '✗'}`).join(' · ')}</p>}
      {q?.config && (
        <div style={{ fontSize: 14, margin: '12px 0' }}>
          <p style={{ marginBottom: 8, opacity: .8 }}>App chỉ tự đăng nền tảng đã tick, và chỉ từ ngày ghi bên cạnh. Trước ngày đó coi như đã lên lịch ngoài app.</p>
          {PF.map(([k, label]) => (
            <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <input type="checkbox" checked={q.config[k].auto} disabled={!q.enabled[k]} onChange={(e) => config(k, { auto: e.target.checked })} />
              <span style={{ width: 90 }}>{label}</span>
              <span>từ</span>
              <input type="date" value={day(q.config[k].from)} onChange={(e) => e.target.value && config(k, { from: `${e.target.value}T00:00:00+07:00` })} style={{ background: '#111', color: '#eee', border: '1px solid #444', borderRadius: 6, padding: 4 }} />
              {!q.enabled[k] && <span style={{ opacity: .6 }}>chưa kết nối</span>}
            </label>
          ))}
          <p style={{ fontSize: 12, opacity: .7 }}>TikTok đang Sandbox và YouTube API chưa audit: bài đăng qua API hiện chỉ ở chế độ riêng tư.</p>
        </div>
      )}
      {q && Object.entries(q.by).map(([p, s]) => <p key={p} style={{ fontSize: 13 }}>{p}: {Object.entries(s).map(([k, v]) => `${k} ${v}`).join(', ')}</p>)}
      <p style={{ margin: '12px 0' }}>
        <button style={btn} onClick={() => act('build')}>Tạo / bổ sung hàng đợi</button>
        <button style={btn} onClick={() => act('tick')}>Chạy mục đến hạn ngay</button>
      </p>
      {next.length > 0 && <p style={{ fontSize: 13, opacity: .8 }}>Sắp tới: {next.map((i) => `clip ${i.clip} ${i.platform} ${new Date(i.runAt).toLocaleString('vi-VN')}`).join(' | ')}</p>}
      {bad.map((i) => <p key={i.id} style={{ fontSize: 13, color: '#f88' }}>{i.id}: {i.error}</p>)}
      {note && <p style={{ fontSize: 13, wordBreak: 'break-word' }}>{note}</p>}
      {clips.length > 0 && (
        <details style={{ marginTop: 12 }}>
          <summary style={{ cursor: 'pointer' }}>Bảng clip × nền tảng</summary>
          <p style={{ fontSize: 12, opacity: .75, margin: '8px 0' }}>✅ app đã đăng · 🕒 chờ tới giờ · 📌 ngoài app / trước mốc · ➖ bỏ qua · ❌ lỗi · ⏸ tạm dừng</p>
          <table style={{ width: '100%', fontSize: 12, textAlign: 'center', borderCollapse: 'collapse' }}>
            <thead><tr><th>Clip</th>{PF.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
            <tbody>{clips.map((n) => (
              <tr key={n} style={{ borderTop: '1px solid #333' }}>
                <td style={{ padding: 3 }}>{n}</td>
                {PF.map(([k]) => { const i = cell[`${n}:${k}`]; return <td key={k} title={i ? `${new Date(i.runAt).toLocaleString('vi-VN')} ${i.note || i.error || ''}` : ''}>{i ? ICON[i.status] || i.status : ''}</td>; })}
              </tr>
            ))}</tbody>
          </table>
        </details>
      )}
    </section>
  );
}

function ThreadsPanel() {
  const [clip, setClip] = useState(11);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const post = async () => {
    if (!window.confirm(`Đăng NGAY clip ${clip} lên Threads (ảnh + caption)?`)) return;
    setBusy(true); setMsg('Đang đăng…');
    try {
      const r = await fetch('/api/social/publish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ platform: 'threads', clip: Number(clip), caption: text }) });
      const d = await r.json();
      setMsg(r.ok ? `Đã đăng Threads (id ${d.publication.postId})` : d.error);
    } catch (e) { setMsg(String(e)); } finally { setBusy(false); }
  };
  return (
    <section style={{ marginTop: 36, paddingTop: 20, borderTop: '1px solid #444' }}>
      <h2 style={{ fontSize: 18, marginBottom: 10 }}>Đăng Threads (ảnh + caption)</h2>
      <label>Số clip (ảnh lấy từ video của clip này)<input style={box} type="number" min={1} max={100} value={clip} onChange={(e) => setClip(e.target.value)} /></label>
      <label>Caption ({text.length}/500)<textarea style={box} rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <button disabled={busy || !text.trim()} onClick={post} style={{ ...box, cursor: 'pointer', background: '#333', border: 0 }}>{busy ? 'Đang đăng…' : 'Đăng ngay lên Threads'}</button>
      {msg && <p style={{ fontSize: 13, wordBreak: 'break-word' }}>{msg}</p>}
    </section>
  );
}

export default function DangPage() {
  const [connected, setConnected] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setMsg(q.get('error') || q.get('ok') || '');
    fetch('/api/social/youtube/upload').then((r) => r.json()).then((d) => setConnected(d.connected)).catch(() => setConnected(false));
  }, []);

  async function submit(e) {
    e.preventDefault();
    const el = e.currentTarget;
    const f = new FormData(el);
    const when = f.get('when');
    f.delete('when');
    if (when) f.set('publishAt', new Date(when).toISOString());
    setBusy(true); setMsg('Đang tải lên…');
    try {
      const r = await fetch('/api/social/youtube/upload', { method: 'POST', body: f });
      const d = await r.json();
      setMsg(r.ok ? `Xong: ${d.url}${d.publishAt ? ' (hẹn ' + new Date(d.publishAt).toLocaleString('vi-VN') + ')' : ''}` : d.error);
      if (r.ok) el.reset();
    } catch (err) {
      setMsg(String(err));
    } finally { setBusy(false); }
  }

  return (
    <main style={{ maxWidth: 520, margin: '40px auto', padding: 16, color: '#eee' }}>
      <h1 style={{ fontSize: 22, marginBottom: 8 }}>Đăng / lên lịch YouTube Shorts</h1>
      <p style={{ marginBottom: 20 }}>
        {connected === null ? 'Đang kiểm tra…' : connected ? 'YouTube: đã kết nối. ' : 'YouTube: chưa kết nối. '}
        <a href="/api/social/youtube/start" style={{ color: '#7ab7ff' }}>{connected ? 'Kết nối lại' : 'Kết nối YouTube'}</a>
      </p>
      <form onSubmit={submit}>
        <label>Video<input style={box} type="file" name="file" accept="video/*" required /></label>
        <label>Tiêu đề<input style={box} name="title" maxLength={100} required /></label>
        <label>Mô tả<textarea style={box} name="description" rows={4} /></label>
        <label>Giờ công khai (để trống = đăng công khai ngay)<input style={box} type="datetime-local" name="when" /></label>
        <p style={{ fontSize: 13, opacity: .75, marginBottom: 14 }}>Tự gắn nhãn nội dung AI và “không dành cho trẻ em”.</p>
        <button disabled={busy || !connected} style={{ ...box, cursor: 'pointer', background: '#c4302b', border: 0 }}>{busy ? 'Đang tải…' : 'Tải lên'}</button>
      </form>
      {msg && <p style={{ marginTop: 12, wordBreak: 'break-word' }}>{msg}</p>}
      <ThreadsPanel />
      <QueuePanel />
    </main>
  );
}
