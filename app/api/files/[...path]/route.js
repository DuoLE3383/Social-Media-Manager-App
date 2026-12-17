import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { GEN_DIR } from '../../../../lib/store';

const MIME = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

// Serve generated files (videos / audio / renders / character image).
// Accepts /api/files/<rel>; also tolerates legacy /generated/<rel> URLs
// stored in old DB records.
function resolveTarget(segments) {
  const clean = (segments || [])
    .map((s) => decodeURIComponent(s))
    .filter((s) => s && s !== '.' && s !== '..');
  // drop a leading 'generated' if the record used the legacy prefix
  if (clean[0] === 'generated' || clean[0] === 'api' || clean[0] === 'files') clean.shift();
  if (!clean.length) return null;
  const target = path.join(GEN_DIR, ...clean);
  if (!target.startsWith(GEN_DIR + path.sep)) return null; // containment check
  return target;
}

export async function GET(req, ctx) {
  const { path: segments } = await ctx.params;
  const target = resolveTarget(segments);
  if (!target || !fs.existsSync(/*turbopackIgnore: true*/ target) || !fs.statSync(/*turbopackIgnore: true*/ target).isFile()) {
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
