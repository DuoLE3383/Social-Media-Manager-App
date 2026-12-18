// Whitelist cho /api/files/* (route công khai, không cần mật khẩu — Meta/TikTok kéo video từ đây).
// Chỉ phục vụ:
//   (a) /api/files/san-sang/<...>.mp4|.mov|.webm  → file video nằm trong CLIP_DIR (thư mục san-sang)
//   (b) /api/files/queue/clipNN.mp4|clipNN.jpg   → bản remux của clip san-sang (lib/queue.mjs remux())
//       và ảnh khung hình Threads (frameJpeg()), nằm trong GEN_DIR/queue
// Mọi thứ khác → null (route trả 404): '..', đường dẫn tuyệt đối, dotfile, symlink trỏ ra ngoài gốc,
// đuôi file khác, file khác trong GEN_DIR (audio/render/ảnh nhân vật...).
import fs from 'fs';
import path from 'path';

export const CLIP_DIR = process.env.CLIP_DIR || '/mnt/c/Users/Duo/Videos/Dao Ly/san-sang';

export const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm']);
const QUEUE_FILE = /^clip\d+\.(mp4|jpg)$/;

function realDir(dir) {
  try {
    const r = fs.realpathSync(/*turbopackIgnore: true*/ dir);
    return fs.statSync(/*turbopackIgnore: true*/ r).isDirectory() ? r : null;
  } catch { return null; }
}

function cleanSegments(segments) {
  if (!Array.isArray(segments) || !segments.length) return null;
  const out = [];
  for (const raw of segments) {
    let s;
    try { s = decodeURIComponent(String(raw)); } catch { return null; }
    if (!s || s === '.' || s === '..' || s.startsWith('.')) return null; // '..', dotfile
    if (/[\\/\0]/.test(s) || path.isAbsolute(s) || /^[a-zA-Z]:/.test(s)) return null;
    out.push(s);
  }
  return out;
}

const inside = (root, p) => p.startsWith(root + path.sep);

// segments: các đoạn đường dẫn sau /api/files/. Trả về đường dẫn thật (realpath) của file được phép, hoặc null.
export function resolveAllowedFile(segments, { genDir, clipDir = CLIP_DIR } = {}) {
  const seg = cleanSegments(segments);
  if (!seg) return null;
  if (seg[0] === 'generated') seg.shift(); // tiền tố cũ /generated/queue/...
  const [scope, ...rest] = seg;
  if (!rest.length) return null;

  let root;
  if (scope === 'queue') {
    if (rest.length !== 1 || !QUEUE_FILE.test(rest[0])) return null;
    root = genDir ? realDir(path.join(genDir, 'queue')) : null;
  } else if (scope === 'san-sang') {
    if (!VIDEO_EXT.has(path.extname(rest[rest.length - 1]).toLowerCase())) return null;
    root = clipDir ? realDir(clipDir) : null;
  } else {
    return null;
  }
  if (!root) return null;

  const candidate = path.resolve(root, ...rest);
  if (!inside(root, candidate)) return null;
  let real;
  try { real = fs.realpathSync(/*turbopackIgnore: true*/ candidate); } catch { return null; }
  if (!inside(root, real)) return null; // symlink trỏ ra ngoài thư mục gốc
  // đuôi file của đích thật cũng phải hợp lệ
  const ext = path.extname(real).toLowerCase();
  if (scope === 'queue' ? !QUEUE_FILE.test(path.basename(real)) : !VIDEO_EXT.has(ext)) return null;
  try { if (!fs.statSync(/*turbopackIgnore: true*/ real).isFile()) return null; } catch { return null; }
  return real;
}
