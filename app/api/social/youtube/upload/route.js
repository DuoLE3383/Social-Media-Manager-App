import { NextResponse } from 'next/server';
import { readDB, writeDB } from '../../../../../lib/store';
import { ytUpload } from '../../../../../lib/social/youtube';

export async function GET() {
  return NextResponse.json({ connected: !!readDB().social?.youtube?.refreshToken });
}

export async function POST(req) {
  const conn = readDB().social?.youtube;
  if (!conn?.refreshToken) return NextResponse.json({ error: 'Chưa kết nối YouTube' }, { status: 400 });
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') return NextResponse.json({ error: 'Chưa chọn video' }, { status: 400 });
  const title = String(form.get('title') || '').trim().slice(0, 100);
  if (!title) return NextResponse.json({ error: 'Thiếu tiêu đề' }, { status: 400 });
  let publishAt = null;
  if (form.get('publishAt')) {
    const t = new Date(String(form.get('publishAt')));
    if (Number.isNaN(t.getTime()) || t.getTime() < Date.now() + 5 * 60 * 1000) {
      return NextResponse.json({ error: 'Giờ hẹn phải sau hiện tại ít nhất 5 phút' }, { status: 400 });
    }
    publishAt = t.toISOString();
  }
  try {
    const video = await ytUpload({
      refreshToken: conn.refreshToken,
      bytes: Buffer.from(await file.arrayBuffer()),
      mime: file.type || 'video/mp4',
      title,
      description: String(form.get('description') || '').slice(0, 5000),
      publishAt,
    });
    const url = `https://youtube.com/shorts/${video.id}`;
    await writeDB((db) => {
      db.publications.unshift({
        id: `pub_${Date.now()}`, clip: null, platform: 'youtube', target: 'YouTube',
        status: 'SUCCESS', postId: video.id, url, caption: title, publishAt,
        createdAt: new Date().toISOString(), finishedAt: new Date().toISOString(),
      });
    });
    return NextResponse.json({ ok: true, url, privacyStatus: video.status?.privacyStatus, publishAt });
  } catch (e) {
    return NextResponse.json({ error: e?.message || 'Upload thất bại' }, { status: 500 });
  }
}
