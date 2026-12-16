import { NextResponse } from 'next/server';
import { writeDB, readDB } from '../../../../../lib/store';
import { fbExchangeCode, fbGetPages } from '../../../../../lib/social/facebook';
import { siteOrigin, backToApp } from '../../../../../lib/social/core';

// Facebook OAuth callback: verify state, exchange code, fetch Pages, save connection.
export async function GET(req) {
  const origin = siteOrigin(req);
  const fail = (msg) => NextResponse.redirect(backToApp(origin, { social_error: msg }));
  try {
    const { searchParams } = new URL(req.url);
    const platformErr = searchParams.get('error_description') || searchParams.get('error');
    if (platformErr) return fail(`Facebook từ chối đăng nhập: ${platformErr}`);

    const code = searchParams.get('code');
    const state = searchParams.get('state');
    if (!code || !state) return fail('Facebook callback thiếu mã xác thực');

    const pending = readDB().social?.oauthStates?.[state];
    if (!pending || pending.platform !== 'facebook') return fail('Phiên đăng nhập Facebook không hợp lệ hoặc đã hết hạn');
    if (Date.now() - pending.createdAt > 15 * 60 * 1000) return fail('Phiên đăng nhập Facebook đã hết hạn — thử lại');
    await writeDB((db) => { delete db.social.oauthStates[state]; });

    const { accessToken, expiresIn } = await fbExchangeCode({
      code,
      redirectUri: `${origin}/api/social/facebook/callback`,
    });
    const pages = await fbGetPages({ accessToken });
    let userName = 'Facebook user';
    try {
      const me = await fetch(`https://graph.facebook.com/v23.0/me?fields=id,name&access_token=${encodeURIComponent(accessToken)}`);
      const meJson = await me.json();
      if (meJson?.name) userName = meJson.name;
    } catch { /* optional */ }

    const conn = {
      userId: null,
      userName,
      accessToken,
      expiresAt: expiresIn ? Date.now() + expiresIn * 1000 : null,
      pages,
      connectedAt: new Date().toISOString(),
    };
    await writeDB((db) => { db.social.facebook = conn; });
    return NextResponse.redirect(backToApp(origin, { social_connected: 'facebook' }));
  } catch (e) {
    return fail(e?.message || 'Kết nối Facebook thất bại');
  }
}
