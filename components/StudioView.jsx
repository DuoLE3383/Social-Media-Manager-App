'use client';

import { useEffect, useMemo, useState } from 'react';
import { buildVideoPrompt, CHARACTER_DESC_VI } from '../lib/promptsClient';

const SIZES = [
  { v: '720x1440', label: '720×1440 — dọc 9:16 (TikTok/Reels)' },
  { v: '864x1152', label: '864×1152 — dọc 3:4' },
  { v: '1024x1024', label: '1024×1024 — vuông' },
  { v: '1344x768', label: '1344×768 — ngang 16:9' },
];

function fmtTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) +
      ' ' + new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  } catch { return ''; }
}

function StatusBadge({ status }) {
  if (status === 'PROCESSING') return <span className="badge wait"><span className="spin" /> ĐANG TẠO…</span>;
  if (status === 'SUCCESS') return <span className="badge done">THÀNH CÔNG</span>;
  return <span className="badge fail">THẤT BẠI</span>;
}

export default function StudioView({ clips, db, notify, refresh }) {
  // ---- selected clip ----
  const [clipNum, setClipNum] = useState(1);
  useEffect(() => {
    const h = (e) => setClipNum(Number(e.detail) || 1);
    window.addEventListener('studio-clip', h);
    return () => window.removeEventListener('studio-clip', h);
  }, []);

  const clip = useMemo(() => clips.find((c) => c.num === clipNum) || clips[0], [clips, clipNum]);

  // ---- video form ----
  const [mode, setMode] = useState('image'); // 'image' | 'text'
  const [prompt, setPrompt] = useState('');
  const [promptTouched, setPromptTouched] = useState(false);
  const [quality, setQuality] = useState('speed');
  const [duration, setDuration] = useState(5);
  const [fps, setFps] = useState(30);
  const [size, setSize] = useState('720x1440');
  const [withAudio, setWithAudio] = useState(false);
  const [creating, setCreating] = useState(false);

  // ---- tts form ----
  const [ttsText, setTtsText] = useState('');
  const [ttsTouched, setTtsTouched] = useState(false);
  const [speed, setSpeed] = useState(0.75);
  const [makingTts, setMakingTts] = useState(false);

  const [charBusy, setCharBusy] = useState(false);
  const [openPrompt, setOpenPrompt] = useState({});
  const [muxPick, setMuxPick] = useState(null); // videoId awaiting audio choice

  const character = db.character;
  const videos = db.videos || [];
  const audios = db.audios || [];
  const renders = db.renders || [];

  // default prompt + tts text follow selected clip
  useEffect(() => {
    if (!promptTouched) setPrompt(buildVideoPrompt({ clip, withImage: mode === 'image' }));
  }, [clip, mode, promptTouched]);
  useEffect(() => {
    if (!ttsTouched) setTtsText(`${clip.script}`);
  }, [clip, ttsTouched]);

  const createVideo = async () => {
    setCreating(true);
    notify(`Đã gửi yêu cầu tạo video cho Clip ${clip.num} — chờ khoảng 1–3 phút…`);
    try {
      const r = await fetch('/api/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clip: clip.num, prompt, mode, quality, duration, fps, size, withAudio }),
      });
      const d = await r.json();
      if (r.ok) {
        notify(`Tác vụ video cho Clip ${clip.num} đã vào hàng đợi`);
        refresh();
      } else notify(d.error || 'Tạo video thất bại', true);
    } catch {
      notify('Không kết nối được máy chủ', true);
    } finally {
      setCreating(false);
    }
  };

  const makeTts = async () => {
    setMakingTts(true);
    try {
      const r = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clip: clip.num, text: ttsText, speed }),
      });
      const d = await r.json();
      if (r.ok) {
        notify(`Đã tạo giọng đọc cho Clip ${clip.num}`);
        refresh();
      } else notify(d.error || 'Tạo giọng đọc thất bại', true);
    } catch {
      notify('Không kết nối được máy chủ', true);
    } finally {
      setMakingTts(false);
    }
  };

  const makeCharacter = async () => {
    setCharBusy(true);
    notify('Đang tạo ảnh nhân vật chuẩn (khoảng 30–40 giây)…');
    try {
      const r = await fetch('/api/character', { method: 'POST' });
      const d = await r.json();
      if (r.ok) { notify('Đã tạo ảnh nhân vật chuẩn'); refresh(); }
      else notify(d.error || 'Tạo ảnh thất bại', true);
    } catch {
      notify('Không kết nối được máy chủ', true);
    } finally {
      setCharBusy(false);
    }
  };

  const deleteVideo = async (id) => {
    try {
      const r = await fetch(`/api/video/${id}`, { method: 'DELETE' });
      if (r.ok) { notify('Đã xóa video'); refresh(); }
    } catch {
      notify('Xóa thất bại', true);
    }
  };

  const deleteAudio = async (id) => {
    try {
      const r = await fetch(`/api/tts?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (r.ok) { notify('Đã xóa giọng đọc'); refresh(); }
    } catch {
      notify('Xóa thất bại', true);
    }
  };

  const doMux = async (videoId, audioId) => {
    notify('Đang ghép video + giọng đọc bằng ffmpeg…');
    try {
      const r = await fetch('/api/mux', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId, audioId, clip: clipNum }),
      });
      const d = await r.json();
      if (r.ok) { notify('Đã ghép xong clip hoàn chỉnh'); refresh(); }
      else notify(d.error || 'Ghép thất bại', true);
    } catch {
      notify('Không kết nối được máy chủ', true);
    }
  };

  const clipTitle = (n) => {
    const c = clips.find((x) => x.num === n);
    return c ? `Clip ${String(n).padStart(2, '0')} — ${c.title}` : 'Không gắn clip';
  };

  const audiosForClip = (n) => audios.filter((a) => a.clip === n);

  return (
    <>
      <div className="mt26">
        <div className="sec-title">Xưởng Video AI</div>
        <div className="sec-sub">
          Biến từng kịch bản thành video dọc 9:16: tạo video AI (giữ đúng nhân vật), tạo giọng đọc trầm chậm, rồi ghép thành clip hoàn chỉnh có tiếng nói.
        </div>
      </div>

      <div className="studio-grid">
        {/* -------- left: forms -------- */}
        <div className="studio-col">
          <div className="card">
            <div className="field">
              <label>CHỌN CLIP</label>
              <select value={clipNum} onChange={(e) => setClipNum(Number(e.target.value))}>
                {clips.map((c) => (
                  <option key={c.num} value={c.num}>
                    Clip {String(c.num).padStart(2, '0')} • Ngày {c.day} • {c.time} — {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="clip-summary">
              <div className="ttl">{clip.title}</div>
              <div className="pl">“{clip.punchline}”</div>
              <div className="mt8" style={{ fontSize: 12, color: 'var(--faint)' }}>
                {clip.weekday} {clip.date} • {clip.time} — {clip.type} • {clip.words} từ • ~15s
              </div>
            </div>
          </div>

          <div className="card">
            <div className="field">
              <label>KIỂU TẠO VIDEO</label>
              <div className="radio-row">
                <div className={`radio-card ${mode === 'image' ? 'on' : ''}`} onClick={() => { setMode('image'); setPromptTouched(false); }}>
                  Giữ đúng nhân vật
                  <span className="sub">Dùng ảnh nhân vật chuẩn làm khung đầu — nhân vật không đổi giữa các clip</span>
                </div>
                <div className={`radio-card ${mode === 'text' ? 'on' : ''}`} onClick={() => { setMode('text'); setPromptTouched(false); }}>
                  Văn bản → video
                  <span className="sub">Mô tả toàn bộ bằng chữ, linh hoạt hơn</span>
                </div>
              </div>
              {mode === 'image' && !character && (
                <div className="hint" style={{ color: 'var(--red)' }}>
                  Chưa có ảnh nhân vật chuẩn — tạo ảnh bên dưới trước khi dùng kiểu này.
                </div>
              )}
            </div>

            <div className="field">
              <label>MÔ TẢ VIDEO (PROMPT)</label>
              <textarea
                rows={6}
                value={prompt}
                onChange={(e) => { setPrompt(e.target.value); setPromptTouched(true); }}
              />
              <div className="hint">
                Mặc định đã điền theo nhân vật chuẩn + chủ đề clip. Bạn có thể sửa tự do. Nhân vật: {CHARACTER_DESC_VI.slice(0, 80)}…
              </div>
            </div>

            <div className="opt-row">
              <div className="field">
                <label>CHẤT LƯỢNG</label>
                <select value={quality} onChange={(e) => setQuality(e.target.value)}>
                  <option value="speed">Nhanh (~1–2 phút)</option>
                  <option value="quality">Đẹp (~3–5 phút)</option>
                </select>
              </div>
              <div className="field">
                <label>THỜI LƯỢNG</label>
                <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                  <option value={5}>5 giây</option>
                  <option value={10}>10 giây</option>
                </select>
              </div>
              <div className="field">
                <label>KHUNG HÌNH</label>
                <select value={size} onChange={(e) => setSize(e.target.value)}>
                  {SIZES.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
                </select>
              </div>
              <div className="field">
                <label>FPS</label>
                <select value={fps} onChange={(e) => setFps(Number(e.target.value))}>
                  <option value={30}>30</option>
                  <option value={60}>60</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={withAudio} onChange={(e) => setWithAudio(e.target.checked)} />
                Tạo âm thanh AI trong video (thường không cần — sẽ ghép giọng đọc sau)
              </label>
            </div>

            <button className="btn primary" onClick={createVideo} disabled={creating || (mode === 'image' && !character)}>
              {creating ? <span className="spin" /> : null} Tạo video AI cho Clip {clip.num}
            </button>
          </div>

          <div className="card">
            <div className="sec-title" style={{ fontSize: 17 }}>Giọng đọc (TTS)</div>
            <div className="sec-sub">Giọng nữ, đọc chậm rãi — chạy tốc độ ~0.7–0.8 để đúng nhịp 15 giây</div>
            <div className="field">
              <label>NỘI DUNG ĐỌC</label>
              <textarea
                rows={5}
                value={ttsText}
                onChange={(e) => { setTtsText(e.target.value); setTtsTouched(true); }}
              />
              <div className="hint">Mặc định là kịch bản đầy đủ của clip đang chọn.</div>
            </div>
            <div className="field">
              <label>TỐC ĐỘ ĐỌC</label>
              <div className="speed-row">
                <input type="range" min="0.5" max="1.2" step="0.05" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
                <span className="val">×{speed.toFixed(2)}</span>
              </div>
            </div>
            <button className="btn primary" onClick={makeTts} disabled={makingTts}>
              {makingTts ? <span className="spin" /> : null} Tạo giọng đọc
            </button>

            <hr className="divider" />

            <div className="sec-title" style={{ fontSize: 17 }}>Ảnh nhân vật chuẩn</div>
            {character ? (
              <div className="char-preview mt14">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={character.path} alt="Nhân vật chuẩn" />
                <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                  Đã tạo {fmtTime(character.savedAt)} — mọi video chế độ “Giữ đúng nhân vật” đều bắt đầu từ ảnh này.
                  <div className="mt8">
                    <button className="btn sm" onClick={makeCharacter} disabled={charBusy}>
                      {charBusy ? <span className="spin" /> : null} Tạo lại
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt8">
                <p style={{ fontSize: 13, color: 'var(--muted)' }}>
                  Tạo một ảnh duy nhất của nhân vật (nữ 28 tuổi, kính vàng hồng, tóc đen dài, áo be trắng) để dùng xuyên suốt 100 clip.
                </p>
                <button className="btn primary mt14" onClick={makeCharacter} disabled={charBusy}>
                  {charBusy ? <span className="spin" /> : null} Tạo ảnh nhân vật chuẩn
                </button>
              </div>
            )}
          </div>
        </div>

        {/* -------- right: jobs -------- */}
        <div className="studio-col jobs-col">
          <div className="card">
            <div className="sec-title" style={{ fontSize: 17 }}>Hàng đợi video ({videos.length})</div>
            <div className="sec-sub">Tác vụ đang tạo sẽ tự cập nhật trạng thái mỗi 5 giây</div>
            {videos.length === 0 && <div className="empty">Chưa có video nào. Chọn clip bên trái rồi bấm “Tạo video AI”.</div>}
            {videos.map((v) => (
              <div className="job-card" key={v.id} style={{ marginBottom: 12 }}>
                <div className="job-head">
                  <span className="lbl">{v.clip ? `CLIP ${String(v.clip).padStart(2, '0')}` : 'KHÔNG GẮN CLIP'}</span>
                  <span className="chip">{v.mode === 'image' ? 'Giữ nhân vật' : 'Văn bản'}</span>
                  <span className="chip">{v.opts?.duration}s • {v.opts?.size} • {v.opts?.quality === 'quality' ? 'Đẹp' : 'Nhanh'}</span>
                  <span className="chip">{fmtTime(v.createdAt)}</span>
                  <StatusBadge status={v.status} />
                </div>
                <div
                  className={`job-prompt ${openPrompt[v.id] ? 'open' : ''}`}
                  onClick={() => setOpenPrompt((p) => ({ ...p, [v.id]: !p[v.id] }))}
                  style={{ cursor: 'pointer' }}
                >
                  {v.prompt}
                </div>
                {v.error && <div style={{ color: 'var(--red)', fontSize: 12.5, marginBottom: 8 }}>{v.error}</div>}
                {v.status === 'SUCCESS' && v.videoPath && (
                  <video className={`job-video ${v.opts?.size === '1344x768' ? 'land' : ''}`} src={v.videoPath} controls preload="metadata" />
                )}
                {v.status === 'SUCCESS' && v.videoPath && (
                  <div className="job-actions">
                    <a className="btn sm primary" href={v.videoPath} download={`clip-${v.clip ?? 'x'}-ai.mp4`}>Tải video</a>
                    {audiosForClip(v.clip).length > 0 ? (
                      <button
                        className="btn sm jade"
                        onClick={() => doMux(v.id, audiosForClip(v.clip)[0].id)}
                      >
                        Ghép với giọng đọc
                      </button>
                    ) : (
                      <button className="btn sm" onClick={() => notify('Hãy tạo giọng đọc cho clip này trước (cột trái)', true)}>
                        Ghép với giọng đọc
                      </button>
                    )}
                    <button className="btn sm red" onClick={() => deleteVideo(v.id)}>Xóa</button>
                  </div>
                )}
                {v.status === 'PROCESSING' && (
                  <div style={{ fontSize: 12, color: 'var(--faint)' }}>Đang xử lý trên máy chủ AI — thường mất 1–3 phút với chế độ Nhanh.</div>
                )}
              </div>
            ))}
          </div>

          <div className="card">
            <div className="sec-title" style={{ fontSize: 17 }}>Giọng đọc ({audios.length})</div>
            {audios.length === 0 && <div className="empty">Chưa có giọng đọc nào.</div>}
            {audios.map((a) => (
              <div className="audio-row" key={a.id}>
                <span className="who"><b>{clipTitle(a.clip)}</b> • ×{a.speed}</span>
                <audio src={a.path} controls preload="metadata" />
                <a className="btn sm" href={a.path} download={`clip-${a.clip ?? 'x'}-voice.wav`}>Tải</a>
                <button className="btn sm red" onClick={() => deleteAudio(a.id)}>Xóa</button>
              </div>
            ))}
          </div>

          <div className="card">
            <div className="sec-title" style={{ fontSize: 17 }}>Clip hoàn chỉnh — video + giọng đọc ({renders.length})</div>
            <div className="sec-sub">Video AI được lặp đến khi hết lời đọc, ghép bằng ffmpeg — mở ra xem rồi đăng</div>
            {renders.length === 0 && <div className="empty">Chưa có clip hoàn chỉnh nào.</div>}
            {renders.map((r) => (
              <div className="job-card" key={r.id} style={{ marginBottom: 12 }}>
                <div className="job-head">
                  <span className="lbl">{r.clip ? `CLIP ${String(r.clip).padStart(2, '0')}` : ''}</span>
                  <span className="chip">{fmtTime(r.createdAt)}</span>
                  <span className="chip">{(r.bytes / 1048576).toFixed(1)} MB</span>
                  <span className="badge done">HOÀN CHỈNH</span>
                </div>
                <video className="job-video" src={r.path} controls preload="metadata" />
                <div className="job-actions">
                  <a className="btn sm primary" href={r.path} download={`clip-${r.clip ?? 'x'}-hoan-chinh.mp4`}>Tải clip hoàn chỉnh</a>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
