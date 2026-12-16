import { NextResponse } from 'next/server';
import { execFile } from 'child_process';
import fs from 'fs';
import { writeDB, readDB, genPath, resolveStored } from '../../../lib/store';

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const { videoId, audioId, clip } = body;
  const db = readDB();
  const video = db.videos.find((v) => v.id === videoId);
  const audio = db.audios.find((a) => a.id === audioId);
  if (!video?.videoPath || video.status !== 'SUCCESS') {
    return NextResponse.json({ error: 'Video chưa sẵn sàng' }, { status: 400 });
  }
  if (!audio) return NextResponse.json({ error: 'Không tìm thấy giọng đọc' }, { status: 400 });

  const vidPath = resolveStored(video.videoPath);
  const audPath = resolveStored(audio.path);
  if (!vidPath || !fs.existsSync(vidPath) || !audPath || !fs.existsSync(audPath)) {
    return NextResponse.json({ error: 'Không tìm thấy file video hoặc giọng đọc trên máy chủ' }, { status: 400 });
  }
  const id = `final_${clip ?? 'x'}_${Date.now()}`;
  const rel = `renders/${id}.mp4`;
  const outPath = genPath(rel);

  try {
    // loop the AI video until the narration ends; re-encode for clean concatenation
    await new Promise((resolve, reject) => {
      execFile('ffmpeg', [
        '-y',
        '-stream_loop', '-1',
        '-i', vidPath,
        '-i', audPath,
        '-map', '0:v:0',
        '-map', '1:a:0',
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '160k',
        '-shortest',
        '-movflags', '+faststart',
        outPath,
      ], { timeout: 120000 }, (err) => (err ? reject(err) : resolve()));
    });
    const bytes = fs.existsSync(outPath) ? fs.statSync(outPath).size : 0;
    if (bytes < 10000) throw new Error('File ghép quá nhỏ — ffmpeg thất bại');

    const render = {
      id,
      clip: clip ?? null,
      videoId,
      audioId,
      path: '/api/files/' + rel,
      bytes,
      createdAt: new Date().toISOString(),
    };
    await writeDB((d) => { d.renders.unshift(render); });
    return NextResponse.json({ ok: true, render });
  } catch (e) {
    if (e?.code === 'ENOENT' || /ENOENT|not found/i.test(String(e?.message))) {
      return NextResponse.json(
        { error: 'Máy chủ này chưa cài ffmpeg — hãy tải video và giọng đọc rồi ghép ở bản local, hoặc dùng tính năng ghép từ máy chủ có ffmpeg.' },
        { status: 501 }
      );
    }
    return NextResponse.json({ error: e?.message || 'Ghép video thất bại' }, { status: 500 });
  }
}
