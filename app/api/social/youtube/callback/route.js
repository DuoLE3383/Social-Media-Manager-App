import { NextResponse } from 'next/server';
import { readDB, writeDB } from '../../../../../lib/store';
import { ytExchangeCode } from '../../../../../lib/social/youtube';
import { siteOrigin } from '../../../../../lib/social/core';

export async function GET(req) {
  const back = (params) => NextResponse.redirect(`${siteOrigin(req)}/dang?${new URLSearchParams(params)}`);
  try {
    const q = new URL(req.url).searchParams;
    if (q.get('error')) return back({ error: `Google từ chối: ${q.get('error')}` });
    const state = q.get('state');
    const pending = readDB().social?.oauthStates?.[state];
    if (!q.get('code') || !pending || pending.platform !== 'youtube' || Date.now() - pending.createdAt > 15 * 60 * 1000) {
      return back({ error: 'Phiên đăng nhập YouTube không hợp lệ hoặc đã hết hạn' });
    }
    await writeDB((db) => { delete db.social.oauthStates[state]; });
    const t = await ytExchangeCode(q.get('code'));
    if (!t.refresh_token) return back({ error: 'Google không trả refresh token, hãy kết nối lại' });
    await writeDB((db) => {
      db.social.youtube = { refreshToken: t.refresh_token, connectedAt: new Date().toISOString() };
    });
    return back({ ok: 'Đã kết nối YouTube' });
  } catch (e) {
    return back({ error: e?.message || 'Kết nối YouTube thất bại' });
  }
}
