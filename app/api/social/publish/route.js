import { NextResponse } from 'next/server';
import { writeDB, readDB, resolveStored } from '../../../../lib/store';
import { tiktokPublishVideo, tiktokPublishStatus } from '../../../../lib/social/tiktok';
import { fbPublishPageVideo } from '../../../../lib/social/facebook';
import { remux, postThreadsImage } from '../../../../lib/queue';
import { ytUpload } from '../../../../lib/social/youtube';
import fs from 'fs';
import { siteOrigin, ensureFreshTikTok, markPosted } from '../../../../lib/social/core';

// POST — publish a finished video/render to TikTok or a Facebook Page.
// body: { platform: 'tiktok'|'facebook', clip, sourceId: 'render:<id>'|'video:<id>', pageId?, caption, privacyLevel? }
export async function POST(req) {
  const origin = siteOrigin(req);
  const body = await req.json().catch(() => ({}));
  const { platform, clip, sourceId, pageId, caption, privacyLevel, title, publishAt } = body;

  if (!['tiktok', 'facebook', 'youtube', 'threads'].includes(platform)) {
    return NextResponse.json({ error: 'Nền tảng không hợp lệ' }, { status: 400 });
  }

  const db = readDB();

  if (platform === 'threads') {
    const num = Number(clip);
    if (!Number.isInteger(num) || num < 1 || num > 100) return NextResponse.json({ error: 'Số clip không hợp lệ' }, { status: 400 });
    const q = (db.queue || []).find((x) => x.clip === num && x.platform === 'threads');
    if ((num >= 3 && num <= 10) || q?.status === 'EXTERNAL'
      || db.publications.some((x) => Number(x.clip) === num && x.platform === 'threads' && x.status === 'SUCCESS')) {
      return NextResponse.json({ error: `Clip ${num} đã được đăng/lên lịch Threads — không đăng trùng` }, { status: 409 });
    }
    const text = String(caption || '').trim();
    if (!text || text.length > 500) return NextResponse.json({ error: 'Caption Threads cần 1–500 ký tự' }, { status: 400 });
    try {
      const postId = await postThreadsImage(num, text);
      const publication = {
        id: `pub_${Date.now()}_threads`, clip: num, platform: 'threads', target: 'Threads', status: 'SUCCESS',
        postId, url: null, error: null, caption: text, createdAt: new Date().toISOString(), finishedAt: new Date().toISOString(),
      };
      await writeDB((d) => {
        d.publications.unshift(publication);
        markPosted(d, num, 'threads', publication.id);
        const it = (d.queue || []).find((x) => x.clip === num && x.platform === 'threads');
        if (it) it.status = 'DONE';
      });
      return NextResponse.json({ ok: true, publication });
    } catch (e) {
      return NextResponse.json({ error: e?.message || 'Đăng Threads thất bại' }, { status: 500 });
    }
  }

  // resolve the media source to a PUBLIC absolute URL (TikTok/Facebook pull from it)
  const source = String(sourceId || '');
  const [kind, id] = source.split(':');
  let storedPath = null;
  if (kind === 'render') storedPath = db.renders.find((r) => r.id === id)?.path;
  if (kind === 'video') storedPath = db.videos.find((v) => v.id === id)?.videoPath;
  if (kind === 'file') {
    try {
      await remux(Number(id));
    } catch (e) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    storedPath = `/api/files/queue/clip${String(Number(id)).padStart(2, '0')}.mp4`;
  }
  if (platform === 'youtube') {
    // chống đăng trùng (clip 03 đã lên lịch ngoài app)
    if (Number(clip) === 3 || db.publications.some((p) => p.clip === clip && p.platform === 'youtube' && p.status === 'SUCCESS')) {
      return NextResponse.json({ error: `Clip ${clip} đã được đăng/lên lịch YouTube — không đăng trùng` }, { status: 409 });
    }
    if (publishAt && !(new Date(publishAt).getTime() > Date.now() + 5 * 60_000)) {
      return NextResponse.json({ error: 'Giờ hẹn phải sau hiện tại ít nhất 5 phút' }, { status: 400 });
    }
  }
  if (!storedPath) {
    return NextResponse.json({ error: 'Không tìm thấy video — hãy tạo video (hoặc ghép clip hoàn chỉnh) trước' }, { status: 400 });
  }
  const file = resolveStored(storedPath);
  if (!file) return NextResponse.json({ error: 'File video không hợp lệ' }, { status: 400 });
  const videoUrl = `${origin}${storedPath.startsWith('/') ? storedPath : `/${storedPath}`}`;

  const publication = {
    id: `pub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    clip: clip ?? null,
    platform,
    target: { facebook: 'Facebook Page', tiktok: 'TikTok', youtube: 'YouTube' }[platform],
    status: 'PROCESSING',
    publishId: null,
    postId: null,
    url: null,
    error: null,
    caption: String(caption || '').slice(0, 2200),
    createdAt: new Date().toISOString(),
    finishedAt: null,
  };

  try {
    if (platform === 'tiktok') {
      const conn = await ensureFreshTikTok(db, writeDB);
      publication.publishId = await tiktokPublishVideo({
        accessToken: conn.accessToken,
        videoUrl,
        caption: publication.caption,
        privacyLevel,
      });
      // TikTok posts asynchronously — stays PROCESSING until status polling says done
    } else if (platform === 'youtube') {
      const yt = db.social?.youtube;
      if (!yt?.refreshToken) throw new Error('Chưa kết nối YouTube — hãy bấm “Kết nối YouTube” trước');
      const v = await ytUpload({
        refreshToken: yt.refreshToken,
        bytes: fs.readFileSync(file),
        mime: 'video/mp4',
        title: `${String(title || `Clip ${clip}`).slice(0, 90)} #Shorts`,
        description: publication.caption,
        publishAt: publishAt ? new Date(publishAt).toISOString() : null,
      });
      publication.postId = v.id;
      publication.status = 'SUCCESS';
      publication.url = `https://youtube.com/shorts/${v.id}`;
      publication.finishedAt = new Date().toISOString();
      await writeDB((d) => {
        markPosted(d, publication.clip, 'youtube', publication.id);
        const q = (d.queue || []).find((x) => x.clip === publication.clip && x.platform === 'youtube');
        if (q && q.status !== 'EXTERNAL') q.status = 'DONE';
      });
    } else {
      const fb = db.social?.facebook;
      if (!fb) throw new Error('Chưa kết nối Facebook — hãy bấm “Kết nối Facebook” trước');
      if (fb.expiresAt && fb.expiresAt < Date.now()) {
        throw new Error('Token Facebook đã hết hạn (~60 ngày) — hãy kết nối lại Facebook');
      }
      const pages = fb.pages || [];
      const page = pages.find((p) => p.id === pageId) || pages[0];
      if (!page) throw new Error('Tài khoản Facebook chưa có Page nào — hãy kết nối lại và chọn quyền truy cập Page');
      publication.target = `Facebook • ${page.name}`;
      publication.postId = await fbPublishPageVideo({
        pageAccessToken: page.accessToken,
        pageId: page.id,
        videoUrl,
        description: publication.caption,
      });
      publication.status = 'SUCCESS';
      publication.url = `https://www.facebook.com/${page.id}/videos/${publication.postId}`;
      publication.finishedAt = new Date().toISOString();
      await writeDB((d) => { markPosted(d, publication.clip, 'facebook', publication.id); });
    }

    await writeDB((d) => { d.publications.unshift(publication); });
    return NextResponse.json({ ok: true, publication });
  } catch (e) {
    return NextResponse.json(
      { error: e?.message || 'Đăng bài thất bại' },
      { status: 500 }
    );
  }
}

// GET — poll TikTok publications that are still PROCESSING and update their status.
export async function GET() {
  const db = readDB();
  const pending = (db.publications || []).filter((p) => p.platform === 'tiktok' && p.status === 'PROCESSING');
  if (pending.length === 0) return NextResponse.json({ publications: db.publications });

  let changed = false;
  try {
    const conn = await ensureFreshTikTok(db, writeDB);
    for (const p of pending) {
      if (!p.publishId) continue;
      try {
        const { status, failReason } = await tiktokPublishStatus({ accessToken: conn.accessToken, publishId: p.publishId });
        if (status === 'PUBLISH_COMPLETE' || status === 'SEND_TO_INBOX') {
          await writeDB((d) => {
            const pub = d.publications.find((x) => x.id === p.id);
            if (pub) {
              pub.status = 'SUCCESS';
              pub.finishedAt = new Date().toISOString();
              if (status === 'SEND_TO_INBOX') pub.url = 'https://www.tiktok.com/inbox';
            }
            markPosted(d, p.clip, 'tiktok', p.id);
          });
          changed = true;
        } else if (status === 'FAILED') {
          await writeDB((d) => {
            const pub = d.publications.find((x) => x.id === p.id);
            if (pub) { pub.status = 'FAIL'; pub.error = failReason || 'TikTok báo thất bại'; pub.finishedAt = new Date().toISOString(); }
          });
          changed = true;
        }
      } catch { /* transient — retry next poll */ }
    }
  } catch (e) {
    // token refresh failed — mark all pending as failed with the reason
    await writeDB((d) => {
      for (const p of pending) {
        const pub = d.publications.find((x) => x.id === p.id);
        if (pub) { pub.status = 'FAIL'; pub.error = e?.message || 'Token TikTok lỗi'; pub.finishedAt = new Date().toISOString(); }
      }
    });
    changed = true;
  }

  const fresh = changed ? readDB().publications : db.publications;
  return NextResponse.json({ publications: fresh, changed });
}
