'use client';

import { useEffect, useMemo, useState } from 'react';
import PublishQueue from './PublishQueue';

const TAGS = '#quycocu #muuluat #trietly #danly #thanhhoc #fyp';

const PLATFORM_LABEL = {
  tiktok: 'TikTok',
  facebook: 'Facebook',
  youtube: 'YouTube',
};

function fmtTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) +
      ' ' + new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  } catch { return ''; }
}

function PubBadge({ status }) {
  if (status === 'PROCESSING') return <span className="badge wait"><span className="spin" /> ĐANG ĐĂNG…</span>;
  if (status === 'SUCCESS') return <span className="badge done">ĐÃ ĐĂNG</span>;
  return <span className="badge fail">THẤT BẠI</span>;
}

function SetupHint({ st }) {
  if (!st || (st.configured.tiktok && st.configured.facebook)) return null;
  return (
    <div className="setup-box mt14">
      <b>Thiết lập API để đăng bài (làm 1 lần):</b>
      <div className="mt8">1. TikTok — tạo app tại <code>developers.tiktok.com</code>, thêm product <b>Content Posting API</b> + <b>Login Kit</b>, verify domain, thêm Redirect URI: <code>{st?.redirectUris?.tiktok}</code></div>
      <div className="mt8">2. Facebook — tạo app tại <code>developers.facebook.com</code>, thêm <b>Facebook Login</b>, thêm Valid OAuth Redirect URI: <code>{st?.redirectUris?.facebook}</code></div>
      <div className="mt8">3. Điền vào file <code>.env.local</code> rồi khởi động lại app: <code>TIKTOK_CLIENT_KEY</code>, <code>TIKTOK_CLIENT_SECRET</code>, <code>FACEBOOK_APP_ID</code>, <code>FACEBOOK_APP_SECRET</code></div>
    </div>
  );
}

export default function PublishView({ clips, db, notify, refresh }) {
  const [st, setSt] = useState(null);

  const [clipNum, setClipNum] = useState(1);
  const [sourceId, setSourceId] = useState('');
  const [caption, setCaption] = useState('');
  const [captionTouched, setCaptionTouched] = useState(false);
  const [privacy, setPrivacy] = useState('SELF_ONLY');
  const [pageId, setPageId] = useState('');
  const [ytWhen, setYtWhen] = useState('');
  const [publishing, setPublishing] = useState(null); // 'tiktok' | 'facebook'

  const clip = useMemo(() => clips.find((c) => c.num === clipNum) || clips[0], [clips, clipNum]);
  const publications = db.publications || [];
  const statuses = db.statuses || {};

  const sources = useMemo(() => {
    const renders = (db.renders || []).filter((r) => r.clip === clipNum)
      .map((r) => ({ id: `render:${r.id}`, label: `Clip hoàn chỉnh (có tiếng) • ${(r.bytes / 1048576).toFixed(1)} MB` }));
    const videos = (db.videos || []).filter((v) => v.clip === clipNum && v.status === 'SUCCESS')
      .map((v) => ({ id: `video:${v.id}`, label: `Video AI • ${v.opts?.duration}s • ${v.opts?.size}` }));
    const files = (st?.clipFiles || []).includes(clipNum)
      ? [{ id: `file:${clipNum}`, label: `File clip ${String(clipNum).padStart(2, '0')} có sẵn trong thư mục` }]
      : [];
    return [...renders, ...videos, ...files];
  }, [db.renders, db.videos, clipNum, st]);

  useEffect(() => {
    let alive = true;
    fetch('/api/social/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d) setSt(d); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (sources.length && !sources.find((s) => s.id === sourceId)) setSourceId(sources[0].id);
    if (!sources.length) setSourceId('');
  }, [sources, sourceId]);

  // default caption follows the selected clip
  useEffect(() => {
    if (!clip) return;
    if (!captionTouched) {
      setCaption(`${clip.title}\n"${clip.punchline}"\n\n${TAGS}`);
    }
  }, [clip, captionTouched]);

  // pick the first Facebook page once connected
  useEffect(() => {
    const pages = st?.facebook?.pages || [];
    if (pages.length && !pages.find((p) => p.id === pageId)) setPageId(pages[0].id);
  }, [st, pageId]);

  // poll TikTok publish status while something is PROCESSING
  useEffect(() => {
    const pending = publications.some((p) => p.status === 'PROCESSING');
    if (!pending) return undefined;
    const t = setInterval(async () => {
      try {
        const r = await fetch('/api/social/publish', { cache: 'no-store' });
        if (r.ok) {
          const d = await r.json();
          if (d.changed) refresh();
        }
      } catch { /* ignore */ }
    }, 6000);
    return () => clearInterval(t);
  }, [publications, refresh]);

  const connect = (platform) => {
    if (!st?.configured?.[platform]) {
      notify('Chưa cấu hình API cho nền tảng này — xem hướng dẫn bên dưới', true);
      return;
    }
    window.location.href = `/api/social/${platform}/start`;
  };

  const disconnect = async (platform) => {
    try {
      const r = await fetch('/api/social/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform }),
      });
      if (r.ok) {
        notify(`Đã ngắt kết nối ${PLATFORM_LABEL[platform]}`);
        const s = await fetch('/api/social/status').then((x) => (x.ok ? x.json() : null)).catch(() => null);
        setSt(s);
        refresh();
      }
    } catch {
      notify('Ngắt kết nối thất bại', true);
    }
  };

  const publish = async (platform) => {
    if (!st?.[platform]?.connected && platform !== 'facebook') { notify(`Chưa kết nối ${PLATFORM_LABEL[platform]}`, true); return; }
    if (platform === 'facebook' && !st?.facebook?.connected) { notify('Chưa kết nối Facebook', true); return; }
    if (!sourceId) { notify('Clip này chưa có video — tạo video trong tab Xưởng Video AI trước', true); return; }
    setPublishing(platform);
    notify(`Đang đăng Clip ${clip.num} lên ${PLATFORM_LABEL[platform]}…`);
    try {
      const r = await fetch('/api/social/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform, clip: clip.num, sourceId, pageId, caption, privacyLevel: privacy, title: clip.title, publishAt: ytWhen ? new Date(ytWhen).toISOString() : null }),
      });
      const d = await r.json();
      if (r.ok) {
        notify(
          d.publication?.status === 'SUCCESS'
            ? `Đã đăng Clip ${clip.num} lên ${PLATFORM_LABEL[platform]}`
            : `TikTok đã nhận Clip ${clip.num} — đang xử lý (tự cập nhật)`
        );
        refresh();
      } else notify(d.error || 'Đăng thất bại', true);
    } catch {
      notify('Không kết nối được máy chủ', true);
    } finally {
      setPublishing(null);
    }
  };

  const tt = st?.tiktok;
  const fb = st?.facebook;
  const yt = st?.youtube;
  const clipStat = statuses[String(clip?.num)] || {};

  return (
    <>
      <div className="mt26">
        <div className="sec-title">Đăng bài qua API</div>
        <div className="sec-sub">
          Kết nối tài khoản TikTok và Facebook Page, rồi đăng thẳng video đã tạo lên nền tảng — không cần tải về tay.
          Video phải ở trên link công khai (bản preview/live), TikTok và Facebook sẽ tự tải từ đó.
        </div>
      </div>

      <div className="studio-grid">
        {/* -------- left: connections + form -------- */}
        <div className="studio-col">
          <div className="card">
            <div className="sec-title" style={{ fontSize: 17 }}>Kết nối tài khoản</div>
            {!st && <div className="empty">Đang tải cấu hình…</div>}
            {st && (
              <>
                <div className="conn-row">
                  <div className="conn-logo tt">♪</div>
                  <div className="conn-name">
                    <b>TikTok</b>
                    <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                      {tt?.connected ? `Đã kết nối: ${tt.displayName}` : 'Chưa kết nối'}
                      {!st.configured.tiktok && ' • Chưa cấu hình API'}
                    </div>
                  </div>
                  {tt?.connected ? (
                    <button className="btn sm red" onClick={() => disconnect('tiktok')}>Ngắt kết nối</button>
                  ) : (
                    <button className="btn sm primary" onClick={() => connect('tiktok')}>Kết nối TikTok</button>
                  )}
                </div>

                <div className="conn-row">
                  <div className="conn-logo fb">f</div>
                  <div className="conn-name">
                    <b>Facebook Page</b>
                    <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                      {fb?.connected
                        ? `Đã kết nối: ${fb.userName} • ${(fb.pages || []).length} Page`
                        : 'Chưa kết nối'}
                      {!st.configured.facebook && ' • Chưa cấu hình API'}
                    </div>
                  </div>
                  {fb?.connected ? (
                    <button className="btn sm red" onClick={() => disconnect('facebook')}>Ngắt kết nối</button>
                  ) : (
                    <button className="btn sm primary" onClick={() => connect('facebook')}>Kết nối Facebook</button>
                  )}
                </div>
                <div className="conn-row">
                  <div className="conn-logo">▶</div>
                  <div className="conn-name">
                    <b>YouTube Shorts</b>
                    <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                      {yt?.connected ? 'Đã kết nối' : 'Chưa kết nối'}
                      {!st.configured.youtube && ' • Chưa cấu hình API'}
                                          </div>
                  </div>
                  {yt?.connected ? (
                    <button className="btn sm red" onClick={() => disconnect('youtube')}>Ngắt kết nối</button>
                  ) : (
                    <button className="btn sm primary" onClick={() => connect('youtube')}>Kết nối YouTube</button>
                  )}
                </div>
                <SetupHint st={st} />
              </>
            )}
          </div>

          <div className="card">
            <div className="sec-title" style={{ fontSize: 17 }}>Nội dung đăng</div>
            <div className="field">
              <label>CHỌN CLIP</label>
              <select value={clipNum} onChange={(e) => { setClipNum(Number(e.target.value)); setCaptionTouched(false); }}>
                {clips.map((c) => (
                  <option key={c.num} value={c.num}>
                    Clip {String(c.num).padStart(2, '0')} • Ngày {c.day} • {c.time} — {c.title}
                  </option>
                ))}
              </select>
              {clipStat.posted && (
                <div className="hint" style={{ color: 'var(--jade)' }}>
                  Clip này đã được đánh dấu ĐÃ ĐĂNG{clipStat.platforms ? ` (${Object.keys(clipStat.platforms).join(', ')})` : ''}.
                </div>
              )}
            </div>

            <div className="field">
              <label>SOURCE VIDEO</label>
              {sources.length ? (
                <select value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
                  {sources.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              ) : (
                <div className="empty">Clip {clip.num} chưa có video — tạo video/ghép tiếng trong tab “Xưởng Video AI” rồi quay lại.</div>
              )}
              <div className="hint">Ưu tiên chọn “Clip hoàn chỉnh” — có sẵn giọng đọc, đăng lên là xong.</div>
            </div>

            <div className="field">
              <label>CAPTION / MÔ TẢ</label>
              <textarea rows={5} value={caption} onChange={(e) => { setCaption(e.target.value); setCaptionTouched(true); }} />
              <div className="hint">TikTok tối đa 2.200 ký tự • Facebook tối đa 5.000 ký tự.</div>
            </div>

            <div className="opt-row">
              <div className="field">
                <label>QUYỀN RIÊNG TƯ TIKTOK</label>
                <select value={privacy} onChange={(e) => setPrivacy(e.target.value)}>
                  <option value="SELF_ONLY">Riêng tư (an toàn khi app chưa duyệt)</option>
                  <option value="PUBLIC_TO_EVERYONE">Công khai</option>
                  <option value="MUTUAL_FOLLOW_FRIENDS">Bạn bè qua lại</option>
                </select>
              </div>
              {fb?.connected && (fb.pages || []).length > 0 && (
                <div className="field">
                  <label>FACEBOOK PAGE</label>
                  <select value={pageId} onChange={(e) => setPageId(e.target.value)}>
                    {fb.pages.map((p) => <option key={p.id} value={p.id}>{p.name}{p.category ? ` — ${p.category}` : ''}</option>)}
                  </select>
                </div>
              )}
            </div>

            <div className="field">
              <label>HẸN GIỜ YOUTUBE (để trống = công khai ngay)</label>
              <input type="datetime-local" value={ytWhen} onChange={(e) => setYtWhen(e.target.value)} />
            </div>

            <div className="pub-actions">
              <button
                className="btn primary"
                onClick={() => publish('youtube')}
                disabled={publishing !== null || !yt?.connected || !sourceId}
              >
                {publishing === 'youtube' ? <span className="spin" /> : null} Đăng lên YouTube
              </button>
              <button
                className="btn primary"
                onClick={() => publish('tiktok')}
                disabled={publishing !== null || !tt?.connected || !sourceId}
              >
                {publishing === 'tiktok' ? <span className="spin" /> : null} Đăng lên TikTok
              </button>
              <button
                className="btn jade"
                onClick={() => publish('facebook')}
                disabled={publishing !== null || !fb?.connected || !sourceId || !pageId}
              >
                {publishing === 'facebook' ? <span className="spin" /> : null} Đăng lên Facebook Page
              </button>
            </div>
          </div>
        </div>

        {/* -------- right: history -------- */}
        <div className="studio-col jobs-col">
          <div className="card">
            <div className="sec-title" style={{ fontSize: 17 }}>Lịch sử đăng ({publications.length})</div>
            <div className="sec-sub">TikTok xử lý theo nền — trạng thái tự cập nhật mỗi 6 giây</div>
            {publications.length === 0 && (
              <div className="empty">Chưa đăng bài nào. Kết nối tài khoản ở cột trái, chọn clip rồi bấm “Đăng lên”.</div>
            )}
            {publications.map((p) => (
              <div className="job-card" key={p.id} style={{ marginBottom: 12 }}>
                <div className="job-head">
                  <span className="lbl">{p.clip ? `CLIP ${String(p.clip).padStart(2, '0')}` : ''}</span>
                  <span className="chip">{PLATFORM_LABEL[p.platform] || p.platform}</span>
                  <span className="chip">{p.target}</span>
                  <span className="chip">{fmtTime(p.createdAt)}</span>
                  <PubBadge status={p.status} />
                </div>
                {p.caption && (
                  <div className="pub-caption">{p.caption}</div>
                )}
                {p.error && <div style={{ color: 'var(--red)', fontSize: 12.5, marginTop: 8 }}>{p.error}</div>}
                {p.status === 'SUCCESS' && (
                  <div className="job-actions">
                    {p.url ? (
                      <a className="btn sm primary" href={p.url} target="_blank" rel="noreferrer">Mở bài đã đăng</a>
                    ) : (
                      <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>Xem trong ứng dụng TikTok</span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <PublishQueue />
      </div>
    </>
  );
}
