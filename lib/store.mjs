import fs from 'fs';
import path from 'path';

// Cloud (ZCode Sites) provides a writable temp dir in $DATA_DIR; local dev keeps ./data
// Bản standalone chạy trong .next/standalone (bị xoá mỗi lần build) → dữ liệu phải nằm ở gốc repo.
const ROOT = process.cwd().replace(/[\\/]\.next[\\/]standalone$/, '');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

const DEFAULT_DB = {
  statuses: {},   // { "1": { posted: true, postedAt: iso, platforms: { tiktok: {...}, facebook: {...} } } }
  videos: [],     // video jobs
  audios: [],     // tts records
  renders: [],    // muxed final clips
  character: null, // { savedAt, prompt, path }
  social: {       // connected social accounts (tokens stay server-side only)
    tiktok: null,   // { openId, displayName, avatarUrl, accessToken, refreshToken, expiresAt, connectedAt }
    facebook: null, // { userId, userName, accessToken, expiresAt, pages: [{id,name,category,accessToken}], connectedAt }
    oauthStates: {},// { state: { platform, createdAt } } — CSRF protection
  },
  publications: [], // publish attempts: { id, clip, platform, target, status, publishId, postId, url, error, caption, createdAt, finishedAt }
};

let writeChain = Promise.resolve();

function ensure() {
  if (!fs.existsSync(/*turbopackIgnore: true*/ DATA_DIR)) fs.mkdirSync(/*turbopackIgnore: true*/ DATA_DIR, { recursive: true });
  if (!fs.existsSync(/*turbopackIgnore: true*/ DB_PATH)) {
    fs.writeFileSync(/*turbopackIgnore: true*/ DB_PATH, JSON.stringify(DEFAULT_DB, null, 1), 'utf-8');
  }
}

export function readDB() {
  ensure();
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    return { ...structuredClone(DEFAULT_DB), ...JSON.parse(raw) };
  } catch {
    return structuredClone(DEFAULT_DB);
  }
}

export function writeDB(mutator) {
  // serialize writes through a promise chain to avoid races
  writeChain = writeChain.then(() => {
    ensure();
    const db = readDB();
    mutator(db);
    const tmp = DB_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1), 'utf-8');
    fs.renameSync(tmp, DB_PATH);
    return db;
  });
  return writeChain;
}

export const GEN_DIR = process.env.DATA_DIR
  ? path.join(process.env.DATA_DIR, 'generated')
  : path.join(ROOT, 'public', 'generated');

export function genPath(...parts) {
  const p = path.join(GEN_DIR, ...parts);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  return p;
}

// Web URL for a generated file, relative to GEN_DIR (e.g. 'videos/x.mp4').
// Served by /api/files/[...path] so it works in the cloud too (no public/ writes).
export function webPath(rel) {
  const clean = String(rel).replace(/^\/+/, '').replace(/^generated\//, '');
  return `/api/files/${clean}`;
}

// Resolve a stored web path ('/api/files/x', '/generated/x') back to an absolute file path.
export function resolveStored(p) {
  if (!p) return null;
  const clean = String(p)
    .replace(/^\/api\/files\//, '')
    .replace(/^\/generated\//, '')
    .split('/').filter((s) => s && s !== '.' && s !== '..').join('/');
  return clean ? genPath(clean) : null;
}
