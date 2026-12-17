// YouTube Data API v3: OAuth + resumable upload, hỗ trợ hẹn giờ công khai (publishAt).
const ALIAS = {
  YOUTUBE_CLIENT_ID: ['YOUTUBE_API'],
  YOUTUBE_CLIENT_SECRET: ['YOUTUBE_SECRET'],
};
const env = (k) => {
  for (const n of [k, ...(ALIAS[k] || [])]) if (process.env[n]) return process.env[n];
  if (k === 'YOUTUBE_REDIRECT_URI' && process.env.APP_ORIGIN) {
    return `${process.env.APP_ORIGIN.replace(/\/$/, '')}/api/social/youtube/callback`;
  }
  return '';
};
export const ytConfigured = () =>
  !!(env('YOUTUBE_CLIENT_ID') && env('YOUTUBE_CLIENT_SECRET') && env('YOUTUBE_REDIRECT_URI'));

export function ytAuthURL(state) {
  const q = new URLSearchParams({
    client_id: env('YOUTUBE_CLIENT_ID'),
    redirect_uri: env('YOUTUBE_REDIRECT_URI'),
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/youtube.upload',
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function token(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: env('YOUTUBE_CLIENT_ID'), client_secret: env('YOUTUBE_CLIENT_SECRET'), ...params,
    }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google OAuth: ${d.error_description || d.error || res.status}`);
  return d;
}

export const ytExchangeCode = (code) =>
  token({ code, grant_type: 'authorization_code', redirect_uri: env('YOUTUBE_REDIRECT_URI') });

export async function ytUpload({ refreshToken, bytes, mime, title, description, publishAt }) {
  const { access_token } = await token({ refresh_token: refreshToken, grant_type: 'refresh_token' });
  const status = {
    privacyStatus: publishAt ? 'private' : 'public',
    selfDeclaredMadeForKids: false,
    containsSyntheticMedia: true,
    ...(publishAt ? { publishAt } : {}),
  };
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${access_token}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mime,
      'X-Upload-Content-Length': String(bytes.length),
    },
    body: JSON.stringify({ snippet: { title, description, categoryId: '22' }, status }),
  });
  if (!init.ok) throw new Error(`YouTube init ${init.status}: ${(await init.text()).slice(0, 500)}`);
  const url = init.headers.get('location');
  const put = await fetch(url, { method: 'PUT', headers: { 'Content-Type': mime }, body: bytes });
  const d = await put.json().catch(() => ({}));
  if (!put.ok || !d.id) throw new Error(`YouTube upload ${put.status}: ${d.error?.message || 'không có video id'}`);
  return d;
}
