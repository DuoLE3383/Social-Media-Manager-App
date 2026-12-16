import { NextResponse } from 'next/server';
import { writeDB, readDB } from '../../../../../lib/store';
import { tiktokExchangeCode, tiktokUserInfo } from '../../../../../lib/social/tiktok';
import { siteOrigin, backToApp } from '../../../../../lib/social/core';

// TikTok OAuth callback: verify state, exchange code, save the connection.
export async function GET(req) {
  const origin = siteOrigin(req);
  const fail = (msg) => NextResponse.redirect(backToApp(origin, { social_error: msg }));
  try {
    const { searchParams } = new URL(req.url);
    const platformErr = searchParams.get('error_description') || searchParams.get('error');
    if (platformErr) return fail(`TikTok từ chối đăng nhập: ${platformErr}`);

    const code = searchParams.get('code');
    const state = searchParams.get('state');
    if (!code || !state) return fail('TikTok callback thiếu mã xác thực');

    const pending = readDB().social?.oauthStates?.[state];
    if (!pending || pending.platform !== 'tiktok') return fail('Phiên đăng nhập TikTok không hợp lệ hoặc đã hết hạn');
    if (Date.now() - pending.createdAt > 15 * 60 * 1000) return fail('Phiên đăng nhập TikTok đã hết hạn — thử lại');
    await writeDB((db) => { delete db.social.oauthStates[state]; });

    const tokens = await tiktokExchangeCode({ code, redirectUri: `${origin}/api/social/tiktok/callback` });
    let user = null;
    try {
      user = await tiktokUserInfo({ accessToken: tokens.access_token, openId: tokens.open_id });
    } catch { /* display name optional */ }

    const conn = {
      openId: tokens.open_id,
      displayName: user?.display_name || 'TikTok user',
      avatarUrl: user?.avatar_url || null,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token || null,
      expiresAt: Date.now() + (tokens.expires_in || 86400) * 1000,
      connectedAt: new Date().toISOString(),
    };
    await writeDB((db) => { db.social.tiktok = conn; });
    return NextResponse.redirect(backToApp(origin, { social_connected: 'tiktok' }));
  } catch (e) {
    return fail(e?.message || 'Kết nối TikTok thất bại');
  }
}
