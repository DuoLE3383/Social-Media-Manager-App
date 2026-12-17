import { NextResponse } from 'next/server';
import { readDB, writeDB } from '../../../../../lib/store';
import { ytExchangeCode } from '../../../../../lib/social/youtube';
import { siteOrigin } from '../../../../../lib/social/core';

export async function GET(req) {
  const origin = (process.env.APP_ORIGIN || siteOrigin(req)).replace(/\/$/, '');
  const back = (params) => NextResponse.redirect(`${origin}/?${new URLSearchParams(params)}`);
  try {
    const q = new URL(req.url).searchParams;
    if (q.get('error')) return back({ social_error: `Google từ chối: ${q.get('error')}` });
    const state = q.get('state');
    const pending = readDB().social?.oauthStates?.[state];
    if (!q.get('code') || !pending || pending.platform !== 'youtube' || Date.now() - pending.createdAt > 15 * 60 * 1000) {
      return back({ social_error: 'Phiên đăng nhập YouTube không hợp lệ hoặc đã hết hạn' });
    }
    await writeDB((db) => { delete db.social.oauthStates[state]; });
    const t = await ytExchangeCode(q.get('code'));
    if (!t.refresh_token) return back({ social_error: 'Google không trả refresh token, hãy kết nối lại' });
    await writeDB((db) => {
      db.social.youtube = { refreshToken: t.refresh_token, connectedAt: new Date().toISOString() };
    });
    return back({ social_connected: 'youtube' });
  } catch (e) {
    return back({ social_error: e?.message || 'Kết nối YouTube thất bại' });
  }
}
