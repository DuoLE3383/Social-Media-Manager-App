import { NextResponse } from 'next/server';
import { writeDB } from '../../../../../lib/store';
import { tiktokConfigured, tiktokAuthURL } from '../../../../../lib/social/tiktok';
import { siteOrigin, backToApp } from '../../../../../lib/social/core';

// Kick off the TikTok OAuth flow (browser redirect).
export async function GET(req) {
  const origin = siteOrigin(req);
  try {
    if (!tiktokConfigured()) {
      return NextResponse.redirect(
        backToApp(origin, {
          social_error: 'Chưa cấu hình TikTok API — cần TIKTOK_CLIENT_KEY và TIKTOK_CLIENT_SECRET trong file .env.local',
        })
      );
    }
    const state = crypto.randomUUID();
    await writeDB((db) => {
      const states = db.social.oauthStates;
      // prune stale states (> 15 min)
      for (const k of Object.keys(states)) {
        if (Date.now() - states[k].createdAt > 15 * 60 * 1000) delete states[k];
      }
      states[state] = { platform: 'tiktok', createdAt: Date.now() };
    });
    return NextResponse.redirect(
      tiktokAuthURL({ redirectUri: `${origin}/api/social/tiktok/callback`, state })
    );
  } catch (e) {
    return NextResponse.redirect(backToApp(origin, { social_error: e?.message || 'Lỗi bắt đầu đăng nhập TikTok' }));
  }
}
