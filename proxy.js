import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'crypto';

// Khoá app bằng APP_PASSWORD (HTTP Basic, user tuỳ ý).
// /api/files/* để công khai vì Facebook/TikTok phải kéo video về từ đó.
const same = (a, b) => {
  const h = (s) => createHash('sha256').update(s).digest();
  return timingSafeEqual(h(a), h(b));
};

export function proxy(req) {
  const path = req.nextUrl.pathname.replace(/^\/100clip(?=\/|$)/, '') || '/';
  if (
    path.startsWith('/api/files/') ||
    /^\/tiktok[\w.-]*\.txt$/.test(path) ||
    path === '/terms.html' || path === '/privacy.html'
  ) return NextResponse.next();

  const password = process.env.APP_PASSWORD;
  if (!password) {
    if (path.startsWith('/api/social/') || path === '/dang') {
      return new NextResponse('Đăng bài đang bị khoá: thêm APP_PASSWORD vào .env rồi khởi động lại app.', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    return NextResponse.next();
  }

  const m = /^Basic (.+)$/i.exec(req.headers.get('authorization') || '');
  if (m) {
    const decoded = Buffer.from(m[1], 'base64').toString('utf-8');
    if (same(decoded.slice(decoded.indexOf(':') + 1), password)) {
      // chặn request ghi đến từ trang web khác (CSRF)
      const site = req.headers.get('sec-fetch-site');
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && site === 'cross-site') {
        return new NextResponse('Forbidden', { status: 403 });
      }
      return NextResponse.next();
    }
  }
  return new NextResponse('Cần mật khẩu', {
    status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Huyen Bao Social", charset="UTF-8"' },
  });
}

export const config = { matcher: ['/((?!_next/static|_next/image).*)'] };
