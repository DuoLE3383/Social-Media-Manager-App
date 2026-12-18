// node --test: whitelist của /api/files (lib/fileAccess.mjs)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { resolveAllowedFile } from '../lib/fileAccess.mjs';

let tmp, genDir, clipDir, outside;
const w = (p, s = 'x') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };

before(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'files-acl-')));
  genDir = path.join(tmp, 'generated');
  clipDir = path.join(tmp, 'Dao Ly', 'san-sang');
  outside = path.join(tmp, 'outside');
  w(path.join(genDir, 'queue', 'clip03.mp4'));
  w(path.join(genDir, 'queue', 'clip03.jpg'));
  w(path.join(genDir, 'queue', 'clip04.mp4.tmp.mp4'));
  w(path.join(genDir, 'queue', '.hidden.mp4'));
  w(path.join(genDir, 'audio', 'a.wav'));
  w(path.join(genDir, 'renders', 'r.mp4'));
  w(path.join(genDir, 'character.png'));
  w(path.join(clipDir, 'Clip05_test.mp4'));
  w(path.join(clipDir, 'sub', 'Clip06_x.webm'));
  w(path.join(clipDir, 'Clip07.MOV'));
  w(path.join(clipDir, 'notes.txt'));
  w(path.join(clipDir, 'still.jpg'));
  w(path.join(clipDir, '.secret.mp4'));
  w(path.join(outside, 'leak.mp4'));
  w(path.join(tmp, '.env'), 'SECRET=1');
  fs.symlinkSync(path.join(outside, 'leak.mp4'), path.join(clipDir, 'escape.mp4'));
  fs.symlinkSync(outside, path.join(clipDir, 'linkdir'));
  fs.symlinkSync(path.join(outside, 'leak.mp4'), path.join(genDir, 'queue', 'clip99.mp4'));
  fs.symlinkSync(path.join(clipDir, 'Clip05_test.mp4'), path.join(clipDir, 'inner.mp4'));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const r = (...seg) => resolveAllowedFile(seg, { genDir, clipDir });

test('cho phép bản remux queue/clipNN.mp4 và ảnh Threads clipNN.jpg', () => {
  assert.equal(r('queue', 'clip03.mp4'), path.join(genDir, 'queue', 'clip03.mp4'));
  assert.equal(r('queue', 'clip03.jpg'), path.join(genDir, 'queue', 'clip03.jpg'));
  assert.equal(r('generated', 'queue', 'clip03.mp4'), path.join(genDir, 'queue', 'clip03.mp4')); // tiền tố cũ
});

test('cho phép video trong san-sang (kể cả thư mục con, đuôi hoa)', () => {
  assert.equal(r('san-sang', 'Clip05_test.mp4'), path.join(clipDir, 'Clip05_test.mp4'));
  assert.equal(r('san-sang', 'sub', 'Clip06_x.webm'), path.join(clipDir, 'sub', 'Clip06_x.webm'));
  assert.equal(r('san-sang', 'Clip07.MOV'), path.join(clipDir, 'Clip07.MOV'));
  assert.equal(r('san-sang', encodeURIComponent('Clip05_test.mp4')), path.join(clipDir, 'Clip05_test.mp4'));
  // symlink nằm trong gốc → trả về đường dẫn thật
  assert.equal(r('san-sang', 'inner.mp4'), path.join(clipDir, 'Clip05_test.mp4'));
});

test('chặn file khác trong GEN_DIR (audio, render, ảnh nhân vật)', () => {
  assert.equal(r('audio', 'a.wav'), null);
  assert.equal(r('renders', 'r.mp4'), null);
  assert.equal(r('character.png'), null);
  assert.equal(r('queue', 'clip04.mp4.tmp.mp4'), null);
  assert.equal(r('queue', 'other.mp4'), null);
  assert.equal(r('queue', 'clip05.mp4'), null); // không tồn tại
  assert.equal(r('queue'), null);
  assert.equal(r('san-sang'), null);
});

test('chặn đuôi không phải video trong san-sang', () => {
  assert.equal(r('san-sang', 'notes.txt'), null);
  assert.equal(r('san-sang', 'still.jpg'), null);
});

test("chặn '..', đường dẫn tuyệt đối, dotfile, ký tự lạ", () => {
  assert.equal(r('san-sang', '..', '..', 'outside', 'leak.mp4'), null);
  assert.equal(r('san-sang', '%2e%2e', 'outside', 'leak.mp4'), null);
  assert.equal(r('san-sang', '..%2F..%2Foutside%2Fleak.mp4'), null);
  assert.equal(r('san-sang', 'sub%5C..%5C..%5Cleak.mp4'), null);
  assert.equal(r('queue', '..', '..', '.env'), null);
  assert.equal(r('..', '.env'), null);
  assert.equal(r(path.join(outside, 'leak.mp4')), null);
  assert.equal(r('san-sang', encodeURIComponent(path.join(outside, 'leak.mp4'))), null);
  assert.equal(r('san-sang', 'C:', 'leak.mp4'), null);
  assert.equal(r('san-sang', '.secret.mp4'), null);
  assert.equal(r('queue', '.hidden.mp4'), null);
  assert.equal(r('san-sang', 'Clip05_test.mp4%00.txt'), null);
  assert.equal(r('san-sang', '%E0%A4%A'), null); // URI lỗi
  assert.equal(resolveAllowedFile([], { genDir, clipDir }), null);
  assert.equal(resolveAllowedFile(undefined, { genDir, clipDir }), null);
});

test('chặn symlink trỏ ra ngoài thư mục gốc', () => {
  assert.equal(r('san-sang', 'escape.mp4'), null);
  assert.equal(r('san-sang', 'linkdir', 'leak.mp4'), null);
  assert.equal(r('queue', 'clip99.mp4'), null);
});

test('gốc không tồn tại → null', () => {
  assert.equal(resolveAllowedFile(['san-sang', 'Clip05_test.mp4'], { genDir, clipDir: path.join(tmp, 'nope') }), null);
  assert.equal(resolveAllowedFile(['queue', 'clip03.mp4'], { genDir: path.join(tmp, 'nope'), clipDir }), null);
});
