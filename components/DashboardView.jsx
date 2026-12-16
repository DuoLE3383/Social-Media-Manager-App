'use client';

import { useState } from 'react';

function ProgressRing({ pct }) {
  const R = 74;
  const C = 2 * Math.PI * R;
  return (
    <div className="ring">
      <svg width="168" height="168">
        <circle cx="84" cy="84" r={R} fill="none" stroke="#272d3c" strokeWidth="10" />
        <circle
          cx="84" cy="84" r={R} fill="none" stroke="url(#g)" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)}
        />
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#b98f3e" />
            <stop offset="1" stopColor="#f0cd8a" />
          </linearGradient>
        </defs>
      </svg>
      <div className="num">
        <div>
          <b>{pct}%</b>
          <span>TIẾN ĐỘ ĐĂNG</span>
        </div>
      </div>
    </div>
  );
}

const WEEK_ORDER = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];

export default function DashboardView({ meta, clips, db, onOpenClip, openStudio, notify, refresh }) {
  const [makingChar, setMakingChar] = useState(false);
  const statuses = db.statuses || {};
  const postedCount = Object.keys(statuses).length;
  const pct = Math.round((postedCount / clips.length) * 100);
  const remaining = clips.length - postedCount;

  const perSeries = meta.series_names.map((name, i) => {
    const s = i + 1;
    const list = clips.filter((c) => c.series === s);
    const done = list.filter((c) => statuses[c.num]).length;
    return { s, name, total: list.length, done };
  });

  // today's date vs campaign
  const now = new Date();
  const start = new Date(2026, 11, 17);
  const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayNum = Math.floor((todayMs - start.getTime()) / 86400000) + 1;
  const inCampaign = dayNum >= 1 && dayNum <= 50;

  let upcoming = [];
  if (inCampaign) {
    const todayClips = clips.filter((c) => c.day === dayNum);
    const todayUnposted = todayClips.filter((c) => !statuses[c.num]);
    upcoming = todayUnposted.length ? todayUnposted : todayClips;
  } else {
    upcoming = clips.filter((c) => !statuses[c.num]).slice(0, 2);
  }

  const generateCharacter = async () => {
    setMakingChar(true);
    notify('Đang tạo ảnh nhân vật chuẩn (khoảng 30–40 giây)...');
    try {
      const r = await fetch('/api/character', { method: 'POST' });
      const d = await r.json();
      if (r.ok) {
        notify('Đã tạo ảnh nhân vật chuẩn');
        refresh();
      } else notify(d.error || 'Tạo ảnh thất bại', true);
    } catch {
      notify('Không kết nối được máy chủ', true);
    } finally {
      setMakingChar(false);
    }
  };

  return (
    <>
      <section className="hero">
        <div className="kicker">{meta.banner}</div>
        <h1>100 clip 15 giây <em>giữ giá, giữ vị thế, giữ lòng người.</em></h1>
        <div className="statline">{meta.statline}</div>
        <div className="strategy">
          <b>Chiến lược:</b> {meta.strategy.replace(/^Chiến lược:\s*/, '')}
        </div>
      </section>

      <div className="dash-grid">
        <div className="card ring-wrap">
          <ProgressRing pct={pct} />
          <div className="ring-legend">
            <span><b>{postedCount}</b> đã đăng</span>
            <span><b>{remaining}</b> còn lại</span>
          </div>
          <div className="series-list mt14">
            {perSeries.map((r) => (
              <div className="series-row" key={r.s}>
                <span className="nm">{r.s}. {r.name}</span>
                <span className="ct">{r.done}/{r.total}</span>
                <div className="bar"><i style={{ width: `${(r.done / r.total) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="sec-title">Tiếp theo cần quay</div>
            <div className="sec-sub">
              {inCampaign
                ? `Hôm nay là Ngày ${dayNum} của chiến dịch`
                : dayNum < 1
                  ? 'Chiến dịch bắt đầu 17/12/2026 — Ngày 1'
                  : 'Chiến dịch đã kết thúc — các clip chưa đăng còn lại'}
            </div>
            <div className="next-up">
              {upcoming.map((c) => (
                <div className="next-card" key={c.num} onClick={() => onOpenClip(c.num)}>
                  <div className="when">CLIP {String(c.num).padStart(2, '0')} • {c.weekday.toUpperCase()} {c.date} • {c.time}</div>
                  <div className="ttl">{c.title}</div>
                  <div className="hook">“{c.hook}”</div>
                </div>
              ))}
              {upcoming.length === 0 && <div className="empty">Toàn bộ 100 clip đã đăng — hoàn thành chiến dịch.</div>}
            </div>
          </div>

          <div className="tri">
            <div className="card">
              <h3>Vì sao 15 giây?</h3>
              <p>{meta.why15}</p>
            </div>
            <div className="card">
              <h3>Nguyên tắc giữ giá</h3>
              <p>{meta.principle}</p>
            </div>
            <div className="card">
              <h3>Nhịp 50 ngày</h3>
              <p>{meta.rhythm}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="card mt20">
        <div className="sec-title">Nhân vật chuẩn — dùng cho cả 100 clip, không đổi nhân vật</div>
        <div className="sec-sub">QUAY DỌC 9:16</div>
        <div className="char-grid">
          <div>
            <p style={{ color: 'var(--muted)', fontSize: 14 }}>{meta.character}</p>
            <ul className="check-list">
              {meta.character_check.map((x) => <li key={x}>{x}</li>)}
            </ul>
            <div className="remind">{meta.character_reminder}</div>
          </div>
          <div>
            {db.character ? (
              <div className="char-preview">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="char-photo" src={db.character.path} alt="Ảnh nhân vật chuẩn" />
                <div>
                  <p style={{ fontSize: 13, color: 'var(--muted)' }}>
                    Ảnh nhân vật chuẩn đã tạo — dùng làm khung đầu cho mọi clip ở chế độ <b style={{ color: 'var(--gold-bright)' }}>Giữ đúng nhân vật</b> trong Xưởng Video AI.
                  </p>
                  <div className="mt14" style={{ display: 'flex', gap: 8 }}>
                    <button className="btn" onClick={generateCharacter} disabled={makingChar}>
                      {makingChar ? <span className="spin" /> : null} Tạo lại ảnh
                    </button>
                    <button className="btn primary" onClick={openStudio}>Vào Xưởng Video AI</button>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <div className="char-photo-empty">
                  <div>
                    <b style={{ color: 'var(--muted)' }}>Chưa có ảnh nhân vật chuẩn</b>
                    <p style={{ marginTop: 6 }}>Tạo một ảnh AI để mọi video đều bắt đầu từ đúng một nhân vật — kính vàng hồng, tóc đen dài, áo be trắng.</p>
                  </div>
                </div>
                <div className="mt14" style={{ display: 'flex', gap: 8 }}>
                  <button className="btn primary" onClick={generateCharacter} disabled={makingChar}>
                    {makingChar ? <span className="spin" /> : null} Tạo ảnh nhân vật chuẩn
                  </button>
                  <button className="btn" onClick={openStudio}>Vào Xưởng Video AI</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt20">
        <div className="sec-title">{meta.guide_title}</div>
        <div className="guide-grid">
          {meta.guide.map((g, i) => (
            <div className="guide-card" key={g.t}>
              <div className="n">{i + 1}</div>
              <h4>{g.t}</h4>
              <p>{g.d}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
