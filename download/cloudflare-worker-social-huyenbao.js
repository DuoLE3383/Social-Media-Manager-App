/**
 * ============================================================
 *  CLOUDFLARE WORKER — Reverse proxy
 *  social.huyenbao.com  →  quy-coc-tu-studio-qb7o.zai-ai.site
 * ============================================================
 *
 * CÁCH CÀI (Cloudflare Dashboard):
 *
 * 1. Vào Workers & Pages → Create → Create Worker
 *    - Tên: social-huyenbao-proxy (tuỳ ý)
 *    - Bấm Deploy, rồi Edit code → xoá toàn bộ, dán TOÀN BỘ file này
 *    - Deploy
 *
 * 2. Thêm route cho Worker:
 *    Worker → Settings → Domains & Routes → Add → Route
 *    Route:  social.huyenbao.com/*
 *    Zone:   huyenbao.com
 *
 * 3. DNS (Cloudflare → huyenbao.com → DNS):
 *    - Record social phải Ở TRẠNG THÁI PROXIED (đám mây màu cam)
 *      (A record trỏ IP, hoặc CNAME trỏ quy-coc-tu-studio-qb7o.zai-ai.site — đều được,
 *       vì Worker sẽ tự gọi đúng origin bên dưới)
 *
 * 4. TẮT CHẶN — rất quan trọng (nếu không sẽ gặp trang "Just a moment..." 403):
 *    - Security → Bots → tắt Bot Fight Mode
 *    - Security → Settings → Security level: Essentially Off
 *    - Hoặc tạo WAF Skip rule cho hostname social.huyenbao.com
 *
 * 5. SSL/TLS → Overview → chế độ: Full
 *    Network → bật HTTP/2 (mặc định đã bật)
 *
 * 6. (Khi dùng đăng nhập TikTok/Facebook) Thêm redirect URI mới
 *    trong TikTok / Facebook developer console:
 *    https://social.huyenbao.com/api/social/tiktok/callback
 *    https://social.huyenbao.com/api/social/facebook/callback
 *
 * ============================================================
 */

const TARGET_ORIGIN = 'https://quy-coc-tu-studio-qb7o.zai-ai.site';
const CUSTOM_HOST = 'social.huyenbao.com';

export default {
  async fetch(request) {
    const url = new URL(request.url);

    // 1:1 proxy — giữ nguyên path + query string
    const targetUrl = TARGET_ORIGIN + url.pathname + url.search;

    // Sao chép header của visitor (cookie, content-type, x-forwarded-* ...)
    // và bỏ các header chỉ có ý nghĩa ở lớp Cloudflare.
    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.delete('cf-connecting-ip');
    headers.delete('cf-ipcountry');
    headers.delete('cf-ray');
    headers.delete('cf-visitor');
    headers.delete('cdn-loop');
    headers.delete('x-forwarded-host'); // origin tự biết hostname của nó
    headers.delete('x-forwarded-proto');

    const init = {
      method: request.method,
      headers,
      redirect: 'manual', // tự xử lý redirect để rewrite Location về domain riêng
    };
    if (!['GET', 'HEAD'].includes(request.method)) {
      init.body = request.body;
      init.duplex = 'half'; // cho phép stream body (upload video)
    }

    let resp;
    try {
      resp = await fetch(targetUrl, init);
    } catch (err) {
      return new Response(
        JSON.stringify({ error: 'Không kết nối được origin', detail: String(err) }),
        { status: 502, headers: { 'content-type': 'application/json; charset=utf-8' } },
      );
    }

    // Rewrite Location: https://...zai-ai.site/xyz → https://social.huyenbao.com/xyz
    const out = new Headers(resp.headers);
    const loc = out.get('location');
    if (loc && loc.startsWith(TARGET_ORIGIN)) {
      out.set('location', 'https://' + CUSTOM_HOST + loc.slice(TARGET_ORIGIN.length));
    }

    // Bỏ header nội bộ của platform đích (tránh nhầm lẫn khi cache)
    out.delete('cf-cache-status');

    return new Response(resp.body, { status: resp.status, headers: out });
  },
};
