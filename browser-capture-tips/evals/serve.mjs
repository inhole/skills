#!/usr/bin/env node
// Serves evals/fixtures on 127.0.0.1 with the slow paths the fixtures need. No dependencies (Node http only).
//   node evals/serve.mjs [port] [--root <dir>]   serves until stopped (agent layer). --root serves a copy of the screens instead.
// /slow/font.ttf  a test font whose "A" is a full em square, sent after DELAY ms (a late web font).
// /slow/red.svg   a 200×200 red picture, sent after DELAY ms (a late lazy image).
import { createServer } from 'node:http';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DELAY = 1500;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

// Smallest TrueType font Chrome accepts: .notdef (empty) and "A" = square from descender to ascender, 1000 units wide.
export function blockFont() {
  const b = (n, f) => { const x = Buffer.alloc(n); f(x); return x; };
  const head = b(54, x => { x.writeUInt32BE(0x10000, 0); x.writeUInt32BE(0x10000, 4); x.writeUInt32BE(0x5f0f3cf5, 12); x.writeUInt16BE(0x000b, 16); x.writeUInt16BE(1000, 18);
    x.writeInt16BE(0, 36); x.writeInt16BE(-200, 38); x.writeInt16BE(1000, 40); x.writeInt16BE(800, 42); x.writeUInt16BE(8, 46); x.writeInt16BE(2, 48); });
  const hhea = b(36, x => { x.writeUInt32BE(0x10000, 0); x.writeInt16BE(800, 4); x.writeInt16BE(-200, 6); x.writeUInt16BE(1000, 10); x.writeInt16BE(1000, 16); x.writeInt16BE(1, 18); x.writeUInt16BE(2, 34); });
  const maxp = b(32, x => { x.writeUInt32BE(0x10000, 0); x.writeUInt16BE(2, 4); x.writeUInt16BE(4, 6); x.writeUInt16BE(1, 8); x.writeUInt16BE(2, 14); });
  const hmtx = b(8, x => { x.writeUInt16BE(1000, 0); x.writeUInt16BE(1000, 4); });
  const glyph = b(36, x => { x.writeInt16BE(1, 0); x.writeInt16BE(0, 2); x.writeInt16BE(-200, 4); x.writeInt16BE(1000, 6); x.writeInt16BE(800, 8); x.writeUInt16BE(3, 10); x.writeUInt16BE(0, 12);
    x.fill(1, 14, 18); [0, 0, 1000, 0].forEach((v, i) => x.writeInt16BE(v, 18 + i * 2)); [-200, 1000, 0, -1000].forEach((v, i) => x.writeInt16BE(v, 26 + i * 2)); });
  const loca = b(6, x => { x.writeUInt16BE(0, 0); x.writeUInt16BE(0, 2); x.writeUInt16BE(18, 4); });
  const cmap = b(44, x => { x.writeUInt16BE(1, 2); x.writeUInt16BE(3, 4); x.writeUInt16BE(1, 6); x.writeUInt32BE(12, 8);
    const s = [4, 32, 0, 4, 4, 1, 0, 0x41, 0xffff, 0, 0x41, 0xffff, 0xffc0, 1, 0, 0]; s.forEach((v, i) => x.writeUInt16BE(v, 12 + i * 2)); });
  const names = [[1, 'EvalBlock'], [2, 'Regular'], [4, 'EvalBlock'], [6, 'EvalBlock']].map(([id, s]) => [id, Buffer.from(s, 'utf16le').swap16()]);
  const name = Buffer.concat([b(6 + names.length * 12, x => { x.writeUInt16BE(names.length, 2); x.writeUInt16BE(6 + names.length * 12, 4);
    let off = 0; names.forEach(([id, s], i) => { const o = 6 + i * 12; [3, 1, 0x409, id, s.length, off].forEach((v, j) => x.writeUInt16BE(v, o + j * 2)); off += s.length; }); }), ...names.map(n => n[1])]);
  const os2 = b(96, x => { x.writeUInt16BE(4, 0); x.writeInt16BE(1000, 2); x.writeUInt16BE(400, 4); x.writeUInt16BE(5, 6); x.write('NONE', 58, 'latin1'); x.writeUInt16BE(0x40, 62);
    x.writeUInt16BE(0x41, 64); x.writeUInt16BE(0x41, 66); x.writeInt16BE(800, 68); x.writeInt16BE(-200, 70); x.writeUInt16BE(800, 74); x.writeUInt16BE(200, 76); x.writeUInt32BE(1, 78);
    x.writeInt16BE(500, 86); x.writeInt16BE(800, 88); x.writeUInt16BE(0x20, 92); });
  const post = b(32, x => { x.writeUInt32BE(0x30000, 0); x.writeInt16BE(-100, 8); x.writeInt16BE(50, 10); });
  const tables = { 'OS/2': os2, cmap, glyf: glyph, head, hhea, hmtx, loca, maxp, name, post };
  const tags = Object.keys(tables).sort(), pad = t => Buffer.concat([t, Buffer.alloc((4 - (t.length % 4)) % 4)]);
  const sum = t => { const p = pad(t); let s = 0; for (let i = 0; i < p.length; i += 4) s = (s + p.readUInt32BE(i)) >>> 0; return s; };
  const dir = b(12 + tags.length * 16, x => { x.writeUInt32BE(0x10000, 0); x.writeUInt16BE(tags.length, 4); x.writeUInt16BE(128, 6); x.writeUInt16BE(3, 8); x.writeUInt16BE(tags.length * 16 - 128, 10); });
  let off = dir.length;
  tags.forEach((t, i) => { const o = 12 + i * 16; dir.write(t, o, 'latin1'); dir.writeUInt32BE(sum(tables[t]), o + 4); dir.writeUInt32BE(off, o + 8); dir.writeUInt32BE(tables[t].length, o + 12); off += pad(tables[t]).length; });
  const font = Buffer.concat([dir, ...tags.map(t => pad(tables[t]))]);
  font.writeUInt32BE((0xb1b0afba - sum(font)) >>> 0, dir.readUInt32BE(12 + tags.indexOf('head') * 16 + 8) + 8);
  return font;
}

const SLOW = {
  '/slow/font.ttf': ['font/ttf', blockFont()],
  '/slow/red.svg': ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#ff0000"/></svg>'],
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };

export const serve = (port = 0, root = ROOT) => new Promise(ok => {
  root = resolve(root);
  const server = createServer((req, res) => {
    let path; try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.statusCode = 400; return res.end(); }
    res.setHeader('cache-control', 'no-store'); // every capture waits for the slow files again
    if (SLOW[path]) { const [type, body] = SLOW[path]; return setTimeout(() => { res.setHeader('content-type', type); res.end(body); }, DELAY); }
    const f = join(root, path.replace(/^\/+/, ''));
    if (!f.startsWith(root + '/') || !existsSync(f) || !statSync(f).isFile()) { res.statusCode = 404; return res.end(); }
    res.setHeader('content-type', TYPES[extname(f)] ?? 'application/octet-stream'); res.end(readFileSync(f));
  });
  server.listen(port, '127.0.0.1', () => ok(server));
});

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const a = process.argv.slice(2), i = a.indexOf('--root');
  const s = await serve(Number(a.find(x => /^\d+$/.test(x))) || 8766, i < 0 ? ROOT : a[i + 1]);
  console.log(`serving at http://127.0.0.1:${s.address().port}/ (Ctrl+C to stop)`);
}
