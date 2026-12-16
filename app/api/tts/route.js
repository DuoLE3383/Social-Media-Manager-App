import { NextResponse } from 'next/server';
import fs from 'fs';
import { getZAI } from '../../../lib/zai';
import { writeDB, readDB, genPath, webPath } from '../../../lib/store';

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const { clip, text, speed = 0.75, voice = 'tongtong' } = body;
  if (!text || !String(text).trim()) {
    return NextResponse.json({ error: 'Thiếu nội dung giọng đọc' }, { status: 400 });
  }

  try {
    const zai = await getZAI();
    const resp = await zai.audio.tts.create({
      input: String(text).slice(0, 1200),
      voice,
      speed: Math.min(1.5, Math.max(0.5, Number(speed) || 0.75)),
      response_format: 'wav',
      stream: false,
    });
    const buf = Buffer.from(new Uint8Array(await resp.arrayBuffer()));
    if (buf.length < 1000) {
      return NextResponse.json({ error: 'API trả về audio rỗng' }, { status: 502 });
    }
    const id = `tts_${clip ?? 'x'}_${Date.now()}`;
    const rel = `audio/${id}.wav`;
    fs.writeFileSync(genPath(rel), buf);
    const audio = {
      id,
      clip: clip ?? null,
      text: String(text),
      speed: Number(speed) || 0.75,
      voice,
      path: webPath(rel),
      bytes: buf.length,
      createdAt: new Date().toISOString(),
    };
    await writeDB((db) => { db.audios.unshift(audio); });
    return NextResponse.json({ ok: true, audio });
  } catch (e) {
    return NextResponse.json({ error: e?.message || 'Tạo giọng đọc thất bại' }, { status: 500 });
  }
}

export async function DELETE(req) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Thiếu id' }, { status: 400 });
  await writeDB((db) => { db.audios = db.audios.filter((a) => a.id !== id); });
  try {
    fs.unlinkSync(genPath(`audio/${id}.wav`));
  } catch {}
  return NextResponse.json({ ok: true });
}
