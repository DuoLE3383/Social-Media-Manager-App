// Facebook Login (OAuth) + Page video publishing via Graph API
// Docs: https://developers.facebook.com/docs/graph-api/reference/page/videos
// Requires env: FACEBOOK_APP_ID, FACEBOOK_APP_SECRET
// Scopes: pages_show_list, pages_manage_posts, pages_read_engagement, instagram_basic, instagram_content_publish
// NOTE: file_url must be publicly reachable by Facebook's servers.

const GRAPH_VERSION = 'v23.0';
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
const DIALOG = `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`;

export const FB_SCOPES = 'pages_show_list,pages_manage_posts,pages_read_engagement,instagram_basic,instagram_content_publish';

export function fbConfigured() {
  return Boolean(process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET);
}

export function fbAuthURL({ redirectUri, state }) {
  const p = new URLSearchParams({
    client_id: process.env.FACEBOOK_APP_ID || '',
    redirect_uri: redirectUri,
    state,
    response_type: 'code',
    scope: FB_SCOPES,
  });
  return `${DIALOG}?${p.toString()}`;
}

async function graphGet(path, params) {
  const url = `${GRAPH}/${path}?${new URLSearchParams(params).toString()}`;
  const res = await fetch(url);
  const json = await res.json().catch(() => ({}));
  if (json.error) {
    throw new Error(json.error.message || `Facebook API lỗi (${json.error.code || res.status})`);
  }
  return json;
}

export async function fbExchangeCode({ code, redirectUri }) {
  const short = await graphGet('oauth/access_token', {
    client_id: process.env.FACEBOOK_APP_ID,
    client_secret: process.env.FACEBOOK_APP_SECRET,
    redirect_uri: redirectUri,
    code,
  });
  // extend to long-lived token (~60 days)
  const long = await graphGet('oauth/access_token', {
    grant_type: 'fb_exchange_token',
    client_id: process.env.FACEBOOK_APP_ID,
    client_secret: process.env.FACEBOOK_APP_SECRET,
    fb_exchange_token: short.access_token,
  }).catch(() => short);
  return {
    accessToken: long.access_token,
    expiresIn: long.expires_in || null, // seconds; null when token never expires
  };
}

// List the user's Pages (with page access tokens) — POST target for videos.
export async function fbGetPages({ accessToken }) {
  const json = await graphGet('me/accounts', {
    fields: 'id,name,category,access_token',
    access_token: accessToken,
    limit: '50',
  });
  let list = json.data || [];

  // Fallback: Page thuộc Business portfolio thường KHÔNG hiện trong me/accounts.
  // Lấy id Page mà người dùng đã tick trong hộp thoại cấp quyền (granular_scopes),
  // rồi đọc từng Page trực tiếp để lấy page access token.
  if (!list.length && process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET) {
    try {
      const dbg = await graphGet('debug_token', {
        input_token: accessToken,
        access_token: `${process.env.FACEBOOK_APP_ID}|${process.env.FACEBOOK_APP_SECRET}`,
      });
      const ids = new Set();
      for (const g of dbg?.data?.granular_scopes || []) {
        if (/^(pages_|business_management)/.test(g.scope)) (g.target_ids || []).forEach((id) => ids.add(id));
      }
      for (const id of ids) {
        try {
          const p = await graphGet(id, { fields: 'id,name,category,access_token', access_token: accessToken });
          if (p?.id && p.access_token) list.push(p);
        } catch { /* bỏ qua id không phải Page */ }
      }
    } catch { /* giữ danh sách rỗng */ }
  }

  return list.map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category || '',
    accessToken: p.access_token,
  }));
}

// Publish a video to a Page from a public URL. Returns the video post id.
export async function fbPublishPageVideo({ pageAccessToken, pageId, videoUrl, description }) {
  const res = await fetch(`https://graph-video.facebook.com/${GRAPH_VERSION}/${pageId}/videos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      file_url: videoUrl,
      description: String(description || '').slice(0, 5000),
      access_token: pageAccessToken,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (json.error) {
    throw new Error(json.error.message || `Đăng video lên Facebook thất bại (HTTP ${res.status})`);
  }
  if (!json.id) {
    throw new Error('Facebook không trả id của video');
  }
  return json.id;
}
