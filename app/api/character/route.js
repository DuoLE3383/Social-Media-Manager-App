import { NextResponse } from 'next/server';
import fs from 'fs';
import { getZAI, CHARACTER_PROMPT_EN } from '../../../lib/zai';
import { writeDB, readDB, genPath, webPath } from '../../../lib/store';

export async function POST() {
  try {
    const zai = await getZAI();
    const img = await zai.images.generations.create({
      prompt: CHARACTER_PROMPT_EN,
      size: '768x1344',
    });
    const b64 = img?.data?.[0]?.base64;
    if (!b64) return NextResponse.json({ error: 'Không nhận được ảnh từ API' }, { status: 502 });

    const rel = 'character.png';
    fs.writeFileSync(genPath(rel), Buffer.from(b64, 'base64'));
    const character = { savedAt: new Date().toISOString(), prompt: CHARACTER_PROMPT_EN, path: webPath(rel) };

    await writeDB((db) => { db.character = character; });
    return NextResponse.json({ ok: true, character });
  } catch (e) {
    return NextResponse.json({ error: e?.message || 'Tạo ảnh nhân vật thất bại' }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ character: readDB().character });
}
