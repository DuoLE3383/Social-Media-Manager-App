import { NextResponse } from 'next/server';
import { writeDB } from '../../../../lib/store';

// Disconnect a social account (removes tokens from the server store).
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const platform = body.platform;
  if (!['tiktok', 'facebook', 'youtube'].includes(platform)) {
    return NextResponse.json({ error: 'Nền tảng không hợp lệ' }, { status: 400 });
  }
  await writeDB((db) => {
    if (db.social) db.social[platform] = null;
  });
  return NextResponse.json({ ok: true });
}
