import { NextResponse } from 'next/server';
import { readDB } from '../../../../lib/store';
import { tiktokConfigured } from '../../../../lib/social/tiktok';
import { fbConfigured } from '../../../../lib/social/facebook';
import { clipFile } from '../../../../lib/queue';
import { ytConfigured } from '../../../../lib/social/youtube';
import { siteOrigin } from '../../../../lib/social/core';

// Connection status for the UI. Never exposes access/refresh tokens.
export async function GET(req) {
  const origin = siteOrigin(req);
  const db = readDB();

  const tt = db.social?.tiktok;
  const fb = db.social?.facebook;
  const fbExpired = fb?.expiresAt ? fb.expiresAt < Date.now() : false;

  return NextResponse.json({
    configured: { tiktok: tiktokConfigured(), facebook: fbConfigured(), youtube: ytConfigured() },
    youtube: { connected: !!db.social?.youtube?.refreshToken },
    clipFiles: Array.from({ length: 100 }, (_, i) => i + 1).filter((n) => clipFile(n)),
    origin,
    redirectUris: {
      tiktok: `${origin}/api/social/tiktok/callback`,
      facebook: `${origin}/api/social/facebook/callback`,
    },
    tiktok: tt
      ? { connected: true, displayName: tt.displayName, avatarUrl: tt.avatarUrl, connectedAt: tt.connectedAt }
      : { connected: false },
    facebook: fb
      ? {
          connected: !fbExpired,
          expired: fbExpired,
          userName: fb.userName,
          connectedAt: fb.connectedAt,
          pages: (fb.pages || []).map((p) => ({ id: p.id, name: p.name, category: p.category })),
        }
      : { connected: false, pages: [] },
  });
}
