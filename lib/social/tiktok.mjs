// TikTok Login Kit (OAuth) + Content Posting API (Direct Post)
// Docs: https://developers.tiktok.com/doc/content-posting-api-get-started
// Requires env: TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET
// Scope used: user.info.basic + video.publish
// NOTE: PULL_FROM_URL requires the video domain to be verified in the TikTok app.

process.env.TIKTOK_CLIENT_KEY ||= process.env.TIKTOK_API;
process.env.TIKTOK_CLIENT_SECRET ||= process.env.TIKTOK_SECRET;

const AUTH_URL = 'https://www.tiktok.com/v2/auth/authorize/';
const TOKEN_URL = 'https://open.tiktokapis.com/v2/oauth/token/';
const USERINFO_URL = 'https://open.tiktokapis.com/v2/user/info/';
const VIDEO_INIT_URL = 'https://open.tiktokapis.com/v2/post/publish/video/init/';
const STATUS_URL = 'https://open.tiktokapis.com/v2/post/publish/status/fetch/';

export const TIKTOK_SCOPES = 'user.info.basic,video.publish';

export function tiktokConfigured() {
  return Boolean(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET);
}

export function tiktokAuthURL({ redirectUri, state }) {
  const p = new URLSearchParams({
    client_key: process.env.TIKTOK_CLIENT_KEY || '',
    scope: TIKTOK_SCOPES,
    response_type: 'code',
    redirect_uri: redirectUri,
    state,
  });
  return `${AUTH_URL}?${p.toString()}`;
}

async function tokenRequest(params) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || json.error?.message || `TikTok OAuth thất bại (HTTP ${res.status})`
    );
  }
  return json; // { access_token, refresh_token, expires_in, open_id, token_type, scope }
}

export async function tiktokExchangeCode({ code, redirectUri }) {
  return tokenRequest({
    client_key: process.env.TIKTOK_CLIENT_KEY,
    client_secret: process.env.TIKTOK_CLIENT_SECRET,
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  });
}

export async function tiktokRefresh({ refreshToken }) {
  return tokenRequest({
    client_key: process.env.TIKTOK_CLIENT_KEY,
    client_secret: process.env.TIKTOK_CLIENT_SECRET,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });
}

export async function tiktokUserInfo({ accessToken, openId }) {
  const url = `${USERINFO_URL}?fields=open_id,display_name,avatar_url&open_id=${encodeURIComponent(openId)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  const json = await res.json().catch(() => ({}));
  const user = json?.data?.user;
  if (!user) {
    throw new Error(json?.error?.message || `Không lấy được thông tin TikTok (HTTP ${res.status})`);
  }
  return user; // { open_id, display_name, avatar_url }
}

// Direct post a video from a public URL. Returns publish_id (poll with tiktokPublishStatus).
export async function tiktokPublishVideo({ accessToken, videoUrl, caption, privacyLevel = 'SELF_ONLY' }) {
  const body = {
    post_info: {
      title: String(caption || '').slice(0, 2200),
      privacy_level: ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY'].includes(privacyLevel)
        ? privacyLevel
        : 'SELF_ONLY',
      disable_duet: false,
      disable_comment: false,
      disable_stitch: false,
    },
    source_info: { source: 'PULL_FROM_URL', video_url: videoUrl },
  };
  const res = await fetch(VIDEO_INIT_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  const errCode = json?.error?.code;
  if (errCode && errCode !== 'ok') {
    throw new Error(json.error.message || `TikTok từ chối yêu cầu (${errCode})`);
  }
  const publishId = json?.data?.publish_id;
  if (!publishId) {
    throw new Error(`TikTok không trả publish_id (HTTP ${res.status})`);
  }
  return publishId;
}

// status: PUBLISH_COMPLETE | PROCESSING_EXPORT | SEND_TO_INBOX | FAILED
export async function tiktokPublishStatus({ accessToken, publishId }) {
  const res = await fetch(STATUS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({ publish_id: publishId }),
  });
  const json = await res.json().catch(() => ({}));
  return {
    status: json?.data?.status || 'PROCESSING_EXPORT',
    failReason: json?.data?.fail_reason || null,
  };
}
