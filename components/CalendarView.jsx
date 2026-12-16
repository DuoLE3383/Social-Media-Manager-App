'use client';

export default function CalendarView({ clips, statuses, onOpenClip }) {
  const days = [];
  for (let d = 1; d <= 50; d++) days.push(clips.filter((c) => c.day === d));

  const now = new Date();
  const start = new Date(2026, 11, 17);
  const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const todayDay = Math.floor((todayMs - start.getTime()) / 86400000) + 1;

  const postedTotal = Object.keys(statuses).length;

  return (
    <>
      <div className="mt26">
        <div className="sec-title">Lịch 50 ngày • 17/12/2026 – 04/02/2027</div>
        <div className="sec-sub">Mỗi ngày 2 clip — sáng 7h00 triết lý, tối 20h00 tình huống thực tế • Nhấp vào một clip để mở kịch bản</div>
      </div>

      <div className="cal-head">
        <span className="chip gold">{postedTotal}/100 clip đã đăng</span>
        <div className="legend">
          <span><i style={{ background: 'var(--jade)' }} />Đã đăng</span>
          <span><i style={{ background: 'var(--red)' }} />Chưa đăng</span>
          <span><i style={{ background: 'transparent', border: '1px solid var(--gold)' }} />Hôm nay</span>
        </div>
      </div>

      <div className="cal-grid">
        {days.map((dayClips) => {
          const d = dayClips[0]?.day;
          const first = dayClips[0];
          if (!first) return null;
          return (
            <div key={d} className={`cal-cell ${d === todayDay ? 'today' : ''}`}>
              <div className="d1">
                <b>Ngày {d}</b>
                <span>{first.date}</span>
              </div>
              {dayClips.map((c) => {
                const posted = !!statuses[c.num];
                return (
                  <button key={c.num} className={`cal-clip ${posted ? 'posted' : ''}`} onClick={() => onOpenClip(c.num)}>
                    <span className="dot" />
                    <span className="tm">{c.time}</span>
                    <div className="tt">{c.title}</div>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </>
  );
}
