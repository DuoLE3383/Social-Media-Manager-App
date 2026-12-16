import { NextResponse } from 'next/server';
import { writeDB, readDB } from '../../../lib/store';

export async function POST(req) {
  const body = await req.json();
  const clip = String(body.clip);
  const posted = !!body.posted;
  if (!clip) return NextResponse.json({ error: 'Thiếu số clip' }, { status: 400 });

  await writeDB((db) => {
    if (posted) {
      db.statuses[clip] = { posted: true, postedAt: new Date().toISOString() };
    } else {
      delete db.statuses[clip];
    }
  });

  return NextResponse.json({ ok: true, statuses: readDB().statuses });
}
