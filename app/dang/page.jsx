'use client';
import { useEffect, useState } from 'react';

const box = { display: 'block', width: '100%', marginTop: 6, marginBottom: 14, padding: 10, borderRadius: 8, border: '1px solid #444', background: '#111', color: '#eee' };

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
    </main>
  );
}
