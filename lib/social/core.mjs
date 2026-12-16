// Shared helpers for the social publishing routes.

// Public origin of this deployment (honours the platform proxy headers;
// they can carry comma-separated lists). Prefer https — the platform always
// serves visitors over TLS, which OAuth providers require in redirect URIs.
export function siteOrigin(req) {
  const protos = String(req.headers.get('x-forwarded-proto') || '')
    .split(',').map((s) => s.trim()).filter(Boolean);
  const proto = protos.includes('https') ? 'https' : (protos[0] || 'http');
  const pick = (h) => String(h || '').split(',')[0].trim();
  const host = pick(req.headers.get('x-forwarded-host')) || pick(req.headers.get('host')) || 'localhost:3000';
  return `${proto}://${host}`;
}

// Build a redirect back to the app with a status query the Shell converts to a toast.
export function backToApp(origin, params) {
  const q = new URLSearchParams(params);
  return `${origin}/?${q.toString()}`;
}

// Return a TikTok connection with a fresh access token (auto-refresh when near expiry).
// Mutates and PERSISTS the refreshed token via writeDB.
export async function ensureFreshTikTok(db, writeDB) {
  const conn = db.social?.tiktok;
  if (!conn) throw new Error('Chưa kết nối TikTok — hãy bấm “Kết nối TikTok” trước');
  const expiresInMs = conn.expiresAt ? conn.expiresAt - Date.now() : 0;
  if (expiresInMs > 120_000) return conn;
  const { tiktokRefresh } = await import('./tiktok.mjs');
  const fresh = await tiktokRefresh({ refreshToken: conn.refreshToken });
  const updated = {
    ...conn,
    accessToken: fresh.access_token,
    refreshToken: fresh.refresh_token || conn.refreshToken,
    expiresAt: Date.now() + (fresh.expires_in || 86400) * 1000,
  };
  await writeDB((d) => {
    if (d.social?.tiktok) d.social.tiktok = updated;
  });
  return updated;
}

// Mark a clip as posted on a platform (keeps the existing posted-count semantics).
export function markPosted(db, clip, platform, publicationId) {
  if (!clip) return;
  const now = new Date().toISOString();
  const entry = db.statuses[String(clip)] || { posted: true, postedAt: now };
  entry.posted = true;
  if (!entry.postedAt) entry.postedAt = now;
  entry.platforms = entry.platforms || {};
  entry.platforms[platform] = { postedAt: now, publicationId: publicationId || null };
  db.statuses[String(clip)] = entry;
}
