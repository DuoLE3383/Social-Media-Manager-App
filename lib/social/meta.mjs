// Instagram Reels (qua Page Facebook) + Threads — Graph API, video lấy từ URL công khai.
const GV = 'v23.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(url, opts) {
  const res = await fetch(url, opts);
  const j = await res.json().catch(() => ({}));
  if (j.error) throw new Error(j.error.message || `Meta API lỗi (${res.status})`);
  return j;
}
const form = (o) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o) });

async function waitFinished(url) {
  for (let i = 0; i < 40; i++) {
    const j = await call(url);
    if (j.status_code === 'FINISHED' || j.status === 'FINISHED') return;
    if (['ERROR', 'EXPIRED'].includes(j.status_code || j.status)) throw new Error(`Xử lý video thất bại: ${j.status_code || j.status} ${j.error_message || ''}`);
    await sleep(5000);
  }
  throw new Error('Quá thời gian chờ xử lý video');
}

export async function igAccountForPage(page) {
  const j = await call(`https://graph.facebook.com/${GV}/${page.id}?fields=instagram_business_account&access_token=${encodeURIComponent(page.accessToken)}`);
  const id = j.instagram_business_account?.id;
  if (!id) throw new Error('Page chưa liên kết tài khoản Instagram Business/Creator');
  return id;
}

export async function igPublishReel({ igUserId, token, videoUrl, caption }) {
  const c = await call(`https://graph.facebook.com/${GV}/${igUserId}/media`,
    form({ media_type: 'REELS', video_url: videoUrl, caption, access_token: token }));
  await waitFinished(`https://graph.facebook.com/${GV}/${c.id}?fields=status_code&access_token=${encodeURIComponent(token)}`);
  const p = await call(`https://graph.facebook.com/${GV}/${igUserId}/media_publish`, form({ creation_id: c.id, access_token: token }));
  return p.id;
}

export async function threadsPublishImage({ token, imageUrl, text }) {
  const c = await call('https://graph.threads.net/v1.0/me/threads',
    form({ media_type: 'IMAGE', image_url: imageUrl, text: String(text).slice(0, 500), access_token: token }));
  await waitFinished(`https://graph.threads.net/v1.0/${c.id}?fields=status&access_token=${encodeURIComponent(token)}`);
  const p = await call('https://graph.threads.net/v1.0/me/threads_publish', form({ creation_id: c.id, access_token: token }));
  return p.id;
}
