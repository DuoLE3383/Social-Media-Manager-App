import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { GEN_DIR } from '../../../../lib/store';
import { resolveAllowedFile } from '../../../../lib/fileAccess';

const MIME = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
};

// Route công khai (proxy.js không đòi mật khẩu) nên chỉ phục vụ video thư mục san-sang:
//   /api/files/san-sang/<file>.mp4|.mov|.webm  (CLIP_DIR)
//   /api/files/queue/clipNN.mp4|.jpg           (bản remux + ảnh Threads của clip san-sang)
// Mọi đường dẫn khác → 404. Xem lib/fileAccess.mjs.
export async function GET(req, ctx) {
  const { path: segments } = await ctx.params;
  const target = resolveAllowedFile(segments, { genDir: GEN_DIR });
  if (!target) {
    return NextResponse.json({ error: 'Không tìm thấy file' }, { status: 404 });
  }

  const type = MIME[path.extname(target).toLowerCase()] || 'application/octet-stream';
  const size = fs.statSync(/*turbopackIgnore: true*/ target).size;
  const range = req.headers.get('range');

  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    const start = m && m[1] ? parseInt(m[1], 10) : 0;
    let end = m && m[2] ? parseInt(m[2], 10) : size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= size) {
      return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    }
    end = Math.min(end, size - 1);
    const stream = fs.createReadStream(/*turbopackIgnore: true*/ target, { start, end });
    return new NextResponse(stream, {
      status: 206,
      headers: {
        'Content-Type': type,
        'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'private, max-age=60',
      },
    });
  }

  const stream = fs.createReadStream(/*turbopackIgnore: true*/ target);
  return new NextResponse(stream, {
    status: 200,
    headers: {
      'Content-Type': type,
      'Content-Length': String(size),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=60',
    },
  });
}
