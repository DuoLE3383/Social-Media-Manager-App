'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

function ClipCard({ clip, posted, onToggle, onStudio, notify }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(`Đã copy ${label}`);
    } catch {
      notify('Trình duyệt chặn clipboard — hãy copy thủ công', true);
    }
  };

  const scriptText = `${clip.title}\n\nHOOK: ${clip.hook}\n\nKỊCH BẢN: ${clip.script}\n\n${clip.points.map((p) => `- ${p}`).join('\n')}\n\nCÂU CHỐT: ${clip.punchline}`;
  const subsText = clip.subs.line1 + '\n' + clip.subs.line2 + '\n' + clip.subs.line3;

  return (
    <article className={`clip-card ${posted ? 'posted' : ''}`} id={`clip-${clip.num}`}>
      <div className="clip-head">
        <span className="lbl">CLIP {String(clip.num).padStart(2, '0')} • SERIES {clip.series} • {clip.weekday.toUpperCase()} {clip.date}</span>
        <span className={`badge ${posted ? 'done' : 'todo'}`}>{posted ? 'ĐÃ ĐĂNG' : 'CHƯA ĐĂNG'}</span>
      </div>
      <h3 className="clip-title">{clip.title}</h3>
      <div className="clip-meta">
        <span className="chip gold">{clip.time} — {clip.type}</span>
        <span className="chip">Ngày {clip.day} • {clip.date}</span>
        <span className="chip">15s • {clip.words} từ</span>
      </div>

      <div className="hook-box">
        <div className="k">HOOK 3S</div>
        <div className="t">“{clip.hook}”</div>
      </div>
      <div className="punch-box">
        <div className="k">CÂU CHỐT</div>
        <div className="t">{clip.punchline}</div>
      </div>

      {open && (
        <>
          <p className="char-line"><b>Nhân vật:</b> Nữ 28 tuổi • Kính gọng mảnh vàng hồng • Tóc đen dài suôn • Áo be trắng • Phòng sáng sạch • Nhìn thẳng camera • Giọng trầm, chậm, nhẹ, điềm</p>
          <div className="script-block">{clip.script}</div>
          <div className="subs-block">
            <div className="k">GỢI Ý CHỮ PHỤ ĐỀ — 3 DÒNG ĐỂ CHÈN KHI ĐĂNG</div>
            <div className="ln"><b>Dòng 1</b><span>{clip.subs.line1}</span></div>
            <div className="ln"><b>Dòng 2</b><span>{clip.subs.line2}</span></div>
            <div className="ln"><b>Dòng 3</b><span>{clip.subs.line3}</span></div>
          </div>
          <ul className="points-list">
            {clip.points.map((p, i) => (
              <li key={i} data-n={`${i + 1}.`}>{p.replace(/^\d+\.\s*/, '')}</li>
            ))}
          </ul>
          <p className="caption-line">Caption: {clip.caption}</p>
        </>
      )}

      <div className="clip-actions">
        <button
          className={`btn sm ${posted ? '' : 'jade'}`}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onToggle(clip.num, !posted);
            setBusy(false);
          }}
        >
          {posted ? '↩ Chưa đăng lại' : '✓ Đánh dấu đã đăng'}
        </button>
        <button className="btn sm primary" onClick={() => onStudio(clip.num)}>Tạo video AI</button>
        <button className="btn sm" onClick={() => copy(scriptText, 'kịch bản')}>Copy kịch bản</button>
        <button className="btn sm" onClick={() => copy(clip.caption, 'caption')}>Copy caption</button>
        <button className="btn sm" onClick={() => copy(subsText, 'phụ đề 3 dòng')}>Copy phụ đề</button>
        <button className="btn sm more-btn" onClick={() => setOpen(!open)}>
          {open ? 'Thu gọn' : 'Xem đầy đủ'}
        </button>
      </div>
    </article>
  );
}

export default function ClipsView({ clips, meta, statuses, togglePosted, openStudio, jumpClipRef, notify }) {
  const [query, setQuery] = useState('');
  const [series, setSeries] = useState(0);
  const [status, setStatus] = useState(0); // 0 all, 1 todo, 2 done

  // scroll to requested clip once after mount/param change
  const scroller = () => {
    const n = jumpClipRef?.current;
    if (!n) return;
    const el = document.getElementById(`clip-${n}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.style.borderColor = 'var(--gold-line)';
      setTimeout(() => { if (el) el.style.borderColor = ''; }, 2200);
      jumpClipRef.current = null;
    }
  };
  useEffect(() => { scroller(); }, []);
  const timer = useRef(null);
  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(scroller, 350);
    return () => clearTimeout(timer.current);
  }, [query, series, status]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clips.filter((c) => {
      if (series && c.series !== series) return false;
      const isPosted = !!statuses[c.num];
      if (status === 1 && isPosted) return false;
      if (status === 2 && !isPosted) return false;
      if (!q) return true;
      return (
        String(c.num).includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.hook.toLowerCase().includes(q) ||
        c.script.toLowerCase().includes(q) ||
        c.punchline.toLowerCase().includes(q)
      );
    });
  }, [clips, query, series, status, statuses]);

  return (
    <>
      <div className="mt26">
        <div className="sec-title">Kho 100 kịch bản clip</div>
        <div className="sec-sub">Mỗi clip: 1 luận điểm + 2–3 ý triển khai + 1 câu chốt • ~15 giây • 40–50 từ</div>
      </div>

      <div className="toolbar">
        <div className="search">
          <span style={{ color: 'var(--faint)' }}>⌕</span>
          <input
            placeholder="Tìm theo số clip, tiêu đề, câu nói, kịch bản…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="series-scroll">
          <button className={`sbtn ${series === 0 ? 'on' : ''}`} onClick={() => setSeries(0)}>Tất cả</button>
          {meta.series_names.map((name, i) => (
            <button key={i + 1} className={`sbtn ${series === i + 1 ? 'on' : ''}`} onClick={() => setSeries(i + 1)}>
              {i + 1}. {name}
            </button>
          ))}
        </div>
        <div className="series-scroll">
          <button className={`sbtn ${status === 0 ? 'on' : ''}`} onClick={() => setStatus(0)}>Tất cả</button>
          <button className={`sbtn ${status === 1 ? 'on' : ''}`} onClick={() => setStatus(1)}>Chưa đăng</button>
          <button className={`sbtn ${status === 2 ? 'on' : ''}`} onClick={() => setStatus(2)}>Đã đăng</button>
        </div>
      </div>

      <div className="count-line">{filtered.length} clip đang hiển thị</div>

      <div className="clips-grid">
        {filtered.map((c) => (
          <ClipCard
            key={c.num}
            clip={c}
            posted={!!statuses[c.num]}
            onToggle={togglePosted}
            onStudio={openStudio}
            notify={notify}
          />
        ))}
      </div>
      {filtered.length === 0 && <div className="empty">Không có clip nào khớp bộ lọc.</div>}
    </>
  );
}
