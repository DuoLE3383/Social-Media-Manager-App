import { NextResponse } from 'next/server';
import { writeDB } from '../../../../../lib/store';
import { fbConfigured, fbAuthURL } from '../../../../../lib/social/facebook';
import { siteOrigin, backToApp } from '../../../../../lib/social/core';

// Kick off the Facebook OAuth flow (browser redirect).
export async function GET(req) {
  const origin = siteOrigin(req);
  try {
    if (!fbConfigured()) {
      return NextResponse.redirect(
        backToApp(origin, {
          social_error: 'Chưa cấu hình Facebook API — cần FACEBOOK_APP_ID và FACEBOOK_APP_SECRET trong file .env.local',
        })
      );
    }
    const state = crypto.randomUUID();
    await writeDB((db) => {
      const states = db.social.oauthStates;
      for (const k of Object.keys(states)) {
        if (Date.now() - states[k].createdAt > 15 * 60 * 1000) delete states[k];
      }
      states[state] = { platform: 'facebook', createdAt: Date.now() };
    });
    return NextResponse.redirect(
      fbAuthURL({ redirectUri: `${origin}/api/social/facebook/callback`, state })
    );
  } catch (e) {
    return NextResponse.redirect(backToApp(origin, { social_error: e?.message || 'Lỗi bắt đầu đăng nhập Facebook' }));
  }
}
