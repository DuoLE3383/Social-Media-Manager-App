'use client';
import { useEffect, useState } from 'react';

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
  const next = (q?.items || []).filter((i) => i.status === 'PENDING').sort((a, b) => a.runAt.localeCompare(b.runAt)).slice(0, 8);
  const bad = (q?.items || []).filter((i) => i.status === 'FAIL' || i.error).slice(0, 5);
  return (
    <section style={{ marginTop: 36, paddingTop: 20, borderTop: '1px solid #444' }}>
      <h2 style={{ fontSize: 18, marginBottom: 10 }}>Hàng đợi 100 clip (tự đăng theo giờ)</h2>
      {q && <p style={{ fontSize: 14, marginBottom: 10 }}>Kết nối: {Object.entries(q.enabled).map(([k, v]) => `${k} ${v ? '✓' : '✗'}`).join(' · ')}</p>}
      {q && Object.entries(q.by).map(([p, s]) => <p key={p} style={{ fontSize: 13 }}>{p}: {Object.entries(s).map(([k, v]) => `${k} ${v}`).join(', ')}</p>)}
      <p style={{ margin: '12px 0' }}>
        <button style={btn} onClick={() => act('build')}>Tạo / bổ sung hàng đợi</button>
        <button style={btn} onClick={() => act('tick')}>Chạy mục đến hạn ngay</button>
      </p>
      {next.length > 0 && <p style={{ fontSize: 13, opacity: .8 }}>Sắp tới: {next.map((i) => `clip ${i.clip} ${i.platform} ${new Date(i.runAt).toLocaleString('vi-VN')}`).join(' | ')}</p>}
      {bad.map((i) => <p key={i.id} style={{ fontSize: 13, color: '#f88' }}>{i.id}: {i.error}</p>)}
      {note && <p style={{ fontSize: 13, wordBreak: 'break-word' }}>{note}</p>}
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
      <QueuePanel />
    </main>
  );
}
