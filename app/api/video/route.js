import { NextResponse } from 'next/server';
import { getZAI } from '../../../lib/zai';
import { writeDB, readDB, genPath, webPath } from '../../../lib/store';

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const {
    clip,
    prompt,
    mode = 'text',          // 'text' | 'image'
    quality = 'speed',
    duration = 5,
    fps = 30,
    size = '720x1440',
    withAudio = false,
  } = body;

  if (!prompt || !String(prompt).trim()) {
    return NextResponse.json({ error: 'Thiếu mô tả video (prompt)' }, { status: 400 });
  }
  if (mode === 'image') {
    const db = readDB();
    if (!db.character) {
      return NextResponse.json({ error: 'Chưa có ảnh nhân vật chuẩn — hãy tạo ảnh nhân vật trước' }, { status: 400 });
    }
  }

  try {
    const zai = await getZAI();
    const payload = {
      prompt: String(prompt).slice(0, 2000),
      quality: quality === 'quality' ? 'quality' : 'speed',
      with_audio: !!withAudio,
      size,
      fps: fps === 60 ? 60 : 30,
      duration: Number(duration) === 10 ? 10 : 5,
    };
    if (mode === 'image') {
      const fs = await import('fs');
      const b64 = fs.readFileSync(genPath('character.png')).toString('base64');
      payload.image_url = `data:image/png;base64,${b64}`;
    }

    const task = await zai.video.generations.create(payload);
    const job = {
      id: task.id,
      clip: clip ?? null,
      prompt: payload.prompt,
      mode,
      opts: { quality: payload.quality, duration: payload.duration, fps: payload.fps, size, with_audio: payload.with_audio },
      status: task.task_status || 'PROCESSING',
      createdAt: new Date().toISOString(),
      videoPath: null,
      error: null,
    };
    await writeDB((db) => { db.videos.unshift(job); });
    return NextResponse.json({ ok: true, job });
  } catch (e) {
    return NextResponse.json({ error: e?.message || 'Tạo tác vụ video thất bại' }, { status: 500 });
  }
}
