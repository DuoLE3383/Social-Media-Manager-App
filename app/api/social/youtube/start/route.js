import { NextResponse } from 'next/server';
import { writeDB } from '../../../../../lib/store';
import { ytConfigured, ytAuthURL } from '../../../../../lib/social/youtube';

export async function GET() {
  if (!ytConfigured()) {
    return NextResponse.json({ error: 'Thiếu YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET / YOUTUBE_REDIRECT_URI trong .env' }, { status: 400 });
  }
  const state = crypto.randomUUID();
  await writeDB((db) => {
    db.social.oauthStates[state] = { platform: 'youtube', createdAt: Date.now() };
  });
  return NextResponse.redirect(ytAuthURL(state));
}
