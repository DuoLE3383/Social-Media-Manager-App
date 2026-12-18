'use client';

import { useCallback, useEffect, useState } from 'react';

const NAME = { youtube: 'YouTube Shorts', facebook: 'Facebook Reels', instagram: 'Instagram Reels', threads: 'Threads', tiktok: 'TikTok' };
const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('vi-VN'));
const pctTxt = (n) => (n == null ? '—' : `${n}%`);
const fld = { padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text)', width: '100%' };
const th = { textAlign: 'left', padding: '8px 10px', color: 'var(--muted)', fontWeight: 500, fontSize: 12.5, borderBottom: '1px solid var(--border)' };
const td = { padding: '8px 10px', fontSize: 13.5, borderBottom: '1px solid var(--border)' };

function GroupTable({ title, rows }) {
  const max = Math.max(1, ...rows.map((r) => r.er || 0));
  return (
    <div className="card">
      <h3 style={{ marginBottom: 10 }}>{title}</h3>
      {rows.length === 0 ? <div className="empty">Chưa có số liệu</div> : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Nhóm</th><th style={th}>Clip</th><th style={th}>TB lượt xem</th><th style={th}>Tương tác</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td style={td}>{r.key}</td><td style={td}>{r.n}</td><td style={td}>{fmt(r.avgViews)}</td>
                <td style={td}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <b style={{ minWidth: 52 }}>{pctTxt(r.er)}</b>
                    <div className="bar" style={{ flex: 1 }}><i style={{ width: `${((r.er || 0) / max) * 100}%` }} /></div>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function AnalyticsView({ notify }) {
  const [a, setA] = useState(null);
  const [f, setF] = useState({ clip: '', platform: 'tiktok', views: '', likes: '', comments: '', shares: '', saves: '', follows: '' });
  const [bulk, setBulk] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { const r = await fetch('/api/analytics', { cache: 'no-store' }); if (r.ok) setA(await r.json()); } catch {}
  }, []);
  useEffect(() => { load(); }, [load]);

  const post = async (body, okMsg) => {
    setBusy(true);
    try {
      const r = await fetch('/api/analytics', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) return notify(d.error || 'Lỗi lưu số liệu', true);
      setA(d);
      notify(d.import ? `${okMsg}: ${d.import.ok} dòng${d.import.bad.length ? `, lỗi ${d.import.bad.length}` : ''}` : okMsg);
    } catch { notify('Không kết nối được máy chủ', true); } finally { setBusy(false); }
  };

  if (!a) return <div className="empty">Đang tải số liệu…</div>;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <>
      <div className="mt26">
        <div className="sec-title">Phân tích hiệu quả • {a.totalClips} clip, 5 nền tảng</div>
        <div className="sec-sub">Tương tác = (thích + bình luận + chia sẻ + lưu) / lượt xem • So với số liệu tham chiếu 2026 • Cập nhật {new Date(a.updatedAt).toLocaleString('vi-VN')}</div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        {a.pipeline.map((p) => {
          const covered = p.done + p.external;
          return (
            <div className="card" key={p.platform}>
              <h3>{NAME[p.platform]}</h3>
              <div style={{ margin: '8px 0', fontSize: 26, fontWeight: 600, color: 'var(--gold-bright)' }}>{covered}<span className="muted" style={{ fontSize: 14 }}> / {p.total}</span></div>
              <div className="bar"><i style={{ width: `${p.total ? (covered / p.total) * 100 : 0}%` }} /></div>
              <p className="muted" style={{ marginTop: 8, fontSize: 12.5 }}>
                App đã đăng {p.done} • Đăng ngoài app {p.external} • Chờ {p.pending}
                {p.fail ? <> • <span style={{ color: 'var(--red)' }}>Lỗi {p.fail}</span></> : null}
                {p.next ? <><br />Kế tiếp: clip {p.next.clip}, {new Date(p.next.runAt).toLocaleString('vi-VN')}</> : null}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt26"><div className="sec-title">Hiệu quả theo nền tảng</div></div>
      <div className="card" style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Nền tảng</th><th style={th}>Clip có số liệu</th><th style={th}>Tổng lượt xem</th><th style={th}>TB lượt xem/clip</th><th style={th}>Tương tác của bạn</th><th style={th}>Mức tham chiếu 2026</th></tr></thead>
          <tbody>
            {a.byPlatform.map((p) => (
              <tr key={p.platform}>
                <td style={td}>{NAME[p.platform]}</td><td style={td}>{p.n}</td><td style={td}>{fmt(p.views)}</td><td style={td}>{fmt(p.avgViews)}</td>
                <td style={td}><b style={{ color: p.er != null && p.benchmark != null ? (p.er >= p.benchmark ? 'var(--jade)' : 'var(--red)') : undefined }}>{pctTxt(p.er)}</b></td>
                <td style={td}>{p.benchmark != null ? `${p.benchmark}%` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt26"><div className="sec-title">Nhận định</div></div>
      <div className="card">
        {a.insights.map((t, i) => <p key={i} style={{ margin: '6px 0' }}>• {t}</p>)}
      </div>

      <div className="mt26"><div className="sec-title">So sánh nội dung</div></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
        <GroupTable title="Loại nội dung" rows={a.byType} />
        <GroupTable title="Khung giờ đăng" rows={a.bySlot} />
        <GroupTable title="Độ dài kịch bản" rows={a.byWords} />
        <GroupTable title="Series" rows={a.bySeries} />
      </div>

      <div className="grid mt26" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
        {[['Top 5 clip hiệu quả nhất', a.top], ['5 clip kém nhất', a.bottom]].map(([t, list]) => (
          <div className="card" key={t}>
            <h3 style={{ marginBottom: 8 }}>{t}</h3>
            {list.length === 0 ? <div className="empty">Cần clip có từ 50 lượt xem trở lên</div> : list.map((r) => (
              <div key={`${r.clip}${r.platform}`} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13.5 }}>
                <b>Clip {r.clip}</b> • {NAME[r.platform]} • {pctTxt(r.er)} • {fmt(r.views)} lượt xem<br /><span className="muted">{r.title}</span>
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="mt26"><div className="sec-title">Nhập số liệu</div>
        <div className="sec-sub">Lấy từ TikTok Studio, YouTube Studio, Meta Business Suite. Nhập lại cùng clip và nền tảng sẽ ghi đè.</div></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Một clip</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input style={fld} placeholder="Số clip" value={f.clip} onChange={set('clip')} inputMode="numeric" />
            <select style={fld} value={f.platform} onChange={set('platform')}>{Object.entries(NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            {[['views', 'Lượt xem'], ['likes', 'Thích'], ['comments', 'Bình luận'], ['shares', 'Chia sẻ'], ['saves', 'Lưu'], ['follows', 'Người theo dõi mới']].map(([k, ph]) => (
              <input key={k} style={fld} placeholder={ph} value={f[k]} onChange={set(k)} inputMode="numeric" />
            ))}
          </div>
          <button className="btn primary" style={{ marginTop: 10 }} disabled={busy || !f.clip} onClick={() => post({ action: 'metric', ...f }, 'Đã lưu số liệu')}>Lưu</button>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Dán nhiều dòng</h3>
          <p className="muted" style={{ fontSize: 12.5, marginBottom: 6 }}>Mỗi dòng: clip, nền tảng (tiktok, youtube, facebook, instagram, threads), views, likes, bình luận, chia sẻ, lưu, theo dõi mới</p>
          <textarea style={{ ...fld, minHeight: 110, fontFamily: 'monospace' }} placeholder={'3,tiktok,1200,85,9,12,20,3\n3,youtube,574,12,0,1,0,1'} value={bulk} onChange={(e) => setBulk(e.target.value)} />
          <button className="btn primary" style={{ marginTop: 10 }} disabled={busy || !bulk.trim()} onClick={() => post({ action: 'bulk', text: bulk }, 'Đã nhập')}>Nhập</button>
        </div>
      </div>

      <div className="mt26"><div className="sec-title">Nền tảng và xu hướng (tham chiếu {a.benchmarks.asOf})</div>
        <div className="sec-sub">Nội dung điềm tĩnh, sống chậm đang có chỗ đứng; chuẩn tương tác khác nhau theo nền tảng</div></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
        {a.benchmarks.platforms.map((p) => (
          <div className="card" key={p.id}><h3>{p.name}</h3><p className="muted" style={{ marginTop: 6 }}>{p.note}</p></div>
        ))}
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        {a.benchmarks.trends.map((t, i) => (
          <p key={i} style={{ margin: '8px 0' }}>• {t.t} <a href={t.url} target="_blank" rel="noreferrer" style={{ color: 'var(--gold-bright)' }}>nguồn</a></p>
        ))}
      </div>
    </>
  );
}
