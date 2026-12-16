import { NextResponse } from 'next/server';
import { readDB } from '../../../lib/store';

export async function GET() {
  const db = readDB();
  return NextResponse.json({
    statuses: db.statuses,
    videos: db.videos,
    audios: db.audios,
    renders: db.renders,
    character: db.character,
  });
}
