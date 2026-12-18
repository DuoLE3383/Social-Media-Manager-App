'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import DashboardView from './DashboardView';
import ClipsView from './ClipsView';
import CalendarView from './CalendarView';
import StudioView from './StudioView';
import PublishView from './PublishView';
import AiStudioView from './AiStudioView';
import AnalyticsView from './AnalyticsView';

const TABS = [
  { id: 'analytics', label: 'Phân tích' },
  { id: 'dash', label: 'Tổng quan' },
  { id: 'clips', label: '100 Clip' },
  { id: 'calendar', label: 'Lịch 50 ngày' },
  { id: 'studio', label: 'Xưởng Video AI' },
  { id: 'ai', label: 'AI Studio' },
  { id: 'publish', label: 'Đăng bài' },
];

export default function Shell({ meta, clips }) {
  const [tab, setTab] = useState('analytics');
  const [db, setDb] = useState({ statuses: {}, videos: [], audios: [], renders: [], character: null });
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const jumpClip = useRef(null); // clip num to scroll to in Clips tab

  const notify = useCallback((msg, err = false) => {
    setToast({ msg, err });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/state', { cache: 'no-store' });
      if (r.ok) setDb(await r.json());
    } catch {}
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  // toast results coming back from social OAuth redirects, then clean the URL
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const ok = q.get('social_connected');
      const err = q.get('social_error');
      if (ok) {
        notify(`Đã kết nối ${({ tiktok: 'TikTok', youtube: 'YouTube' })[ok] || 'Facebook'} thành công`);
        refresh();
      }
      if (err) notify(decodeURIComponent(err), true);
      if (ok || err) window.history.replaceState({}, '', window.location.pathname);
    } catch {}
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // poll processing video jobs
  useEffect(() => {
    const pending = (db.videos || []).filter((v) => v.status === 'PROCESSING');
    if (pending.length === 0) return;
    const t = setInterval(async () => {
      let changed = false;
      for (const j of pending) {
        try {
          const r = await fetch(`/api/video/${j.id}`, { cache: 'no-store' });
          if (r.ok) {
            const { job } = await r.json();
            if (job && job.status !== 'PROCESSING') changed = true;
            if (job?.pollError) changed = false;
          }
        } catch {}
      }
      if (changed) refresh();
    }, 5000);
    return () => clearInterval(t);
  }, [db.videos, refresh]);

  const togglePosted = useCallback(async (clipNum, posted) => {
    try {
      const r = await fetch('/api/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clip: clipNum, posted }),
      });
      const d = await r.json();
      if (r.ok) {
        setDb((p) => ({ ...p, statuses: d.statuses }));
        notify(posted ? `Clip ${clipNum} đã đánh dấu ĐÃ ĐĂNG` : `Clip ${clipNum} chuyển về CHƯA ĐĂNG`);
      } else notify(d.error || 'Lỗi cập nhật', true);
    } catch {
      notify('Không kết nối được máy chủ', true);
    }
  }, [notify]);

  const openStudio = useCallback((clipNum) => {
    setTab('studio');
    window.dispatchEvent(new CustomEvent('studio-clip', { detail: clipNum }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openClipInList = useCallback((clipNum) => {
    jumpClip.current = clipNum;
    setTab('clips');
  }, []);

  const postedCount = Object.keys(db.statuses || {}).length;
  const pct = Math.round((postedCount / clips.length) * 100);

  return (
    <>
      <header className="hdr">
        <div className="hdr-in">
          <div className="brand">
            <div className="seal">鬼谷</div>
            <div className="brand-t">
              <b>HUYEN BAO SOCIAL</b>
              <span>MƯU LƯỢC ĐÔNG PHƯƠNG • TRANG CÁ NHÂN</span>
            </div>
          </div>
          <nav className="tabs">
            {TABS.map((t) => (
              <button key={t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
          <div className="hdr-right">
            <div className="prog-chip">
              <b>{postedCount}/100</b>
              <div className="bar"><i style={{ width: `${pct}%` }} /></div>
              <span>{pct}%</span>
            </div>
          </div>
        </div>
      </header>

      <main className="wrap">
        {tab === 'analytics' && <AnalyticsView notify={notify} />}
        {tab === 'dash' && (
          <DashboardView meta={meta} clips={clips} db={db} onOpenClip={openClipInList} openStudio={openStudio} notify={notify} refresh={refresh} />
        )}
        {tab === 'clips' && (
          <ClipsView clips={clips} meta={meta} statuses={db.statuses || {}} togglePosted={togglePosted} openStudio={openStudio} jumpClipRef={jumpClip} notify={notify} />
        )}
        {tab === 'calendar' && (
          <CalendarView clips={clips} statuses={db.statuses || {}} onOpenClip={openClipInList} />
        )}
        {tab === 'studio' && (
          <StudioView clips={clips} db={db} notify={notify} refresh={refresh} />
        )}
        {tab === 'ai' && (
          <AiStudioView notify={notify} />
        )}
        {tab === 'publish' && (
          <PublishView clips={clips} db={db} notify={notify} refresh={refresh} />
        )}
      </main>

      <footer className="ftr">{meta.footer}</footer>

      {toast && <div className={`toast ${toast.err ? 'err' : ''}`}>{toast.msg}</div>}
    </>
  );
}
