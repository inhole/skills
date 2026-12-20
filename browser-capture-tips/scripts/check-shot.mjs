#!/usr/bin/env node
// Checks a capture after it is taken (SKILL.md "찍은 뒤 확인"). Needs ImageMagick 7 (`magick`); no other dependency.
// Usage: node check-shot.mjs <png...> [--width 1440] [--zoom 0.9 --height 900] [--bands 844] [--same <png>] [--json]
//   --width   the asked width: the picture must be this wide (a full-page shot 15px narrower, the scrollbar, is noted, not failed)
//   --zoom    browser zoom of the profile when the shot was zoom-corrected (SKILL.md: zoom profile): checks for a tiled picture
//   --height  the emulated height given for that shot (default: picture height)
//   --bands   phone long capture: the window height; the first band repeated below it means fullPage repeated the first screen
//   --same    a second shot taken the same way: identical means the page had stopped moving
// Prints one line per check and exits 1 when any line is NG. Passing does not replace opening the picture to see the target is all in.
import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// `magick compare` prints its number on stderr (exit 0 same, 1 different), so both streams are read.
const magick = (...a) => {
  const r = spawnSync('magick', a, { encoding: 'utf8' });
  if (r.error?.code === 'ENOENT') throw new Error('magick (ImageMagick 7) not found: install it, or open the picture and check by eye');
  if (r.status > 1) throw new Error(`magick ${a[0]}: ${r.stderr.trim().split('\n')[0]}`);
  return (r.stdout + r.stderr).trim();
};
// PNG header: width and height at bytes 16 and 20.
export const dims = png => { const b = readFileSync(png); if (b.toString('latin1', 1, 4) !== 'PNG') throw new Error(`${png}: not a PNG`); return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }; };
const crop = (png, w, h, x, y) => `${png}[${Math.round(w)}x${Math.round(h)}+${Math.round(x)}+${Math.round(y)}]`;
// Captures carry the display colour profile (pure red comes out about 253,0,19, pure green 35,253,53), so colours match within `tol` per channel.
// Number of pixels that differ (fuzz 2%) between two areas; 0 = the same.
export const diff = (a, b) => Number.parseFloat(magick('compare', '-metric', 'AE', '-fuzz', '2%', a, b, 'null:').split(/\s/)[0]);
export const regionDiff = (a, b, [x, y, w, h]) => diff(crop(a, w, h, x, y), crop(b, w, h, x, y));
export const rgb = (png, x, y) => (magick(crop(png, 1, 1, x, y), '-depth', '8', '-colorspace', 'sRGB', 'txt:-').match(/\((\d+(?:\.\d+)?),(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)/) ?? []).slice(1, 4).map(Number);
export const near = (a, hex, tol = 64) => { const c = hex.replace('#', '').match(/../g).map(h => parseInt(h, 16)); return a.length === 3 && a.every((v, i) => Math.abs(v - c[i]) <= tol); };
export const whiteRatio = png => Number(magick(png, '-alpha', 'off', '-fuzz', '2%', '-fill', 'black', '+opaque', 'white', '-format', '%[fx:mean]', 'info:'));
// Box around everything that is not the background colour (taken from the corners).
export const contentBox = png => { const [w, h, x, y] = magick(png, '-alpha', 'off', '-fuzz', '2%', '-trim', '-format', '%w %h %X %Y', 'info:').split(/\s+/).map(Number.parseFloat); return { x, y, width: w, height: h }; };
// Zoom-corrected shots can repeat the screen every width×zoom across and height×zoom down (SKILL.md, zoom profile).
export function tiled(png, { width, zoom, height }) {
  const d = dims(png), X = Math.round(width * zoom), Y = Math.round((height ?? d.height) * zoom), out = { across: false, down: false };
  if (X + 200 <= d.width) out.across = diff(crop(png, 200, 80, 0, 0), crop(png, 200, 80, X, 0)) === 0;
  if (Y + 80 <= d.height) out.down = diff(crop(png, X, 80, 0, 0), crop(png, X, 80, 0, Y)) === 0;
  return out;
}
// fullPage at phone width repeats the first screen: the band under the first window height equals the first band.
export function repeats(png, band) {
  const d = dims(png);
  if (d.height < band * 2) return false;
  if (Number(magick(crop(png, d.width, band, 0, 0), '-format', '%[fx:standard_deviation]', 'info:')) === 0) return false; // one flat colour proves nothing
  return diff(crop(png, d.width, band, 0, 0), crop(png, d.width, band, 0, band)) === 0;
}

export function check(png, o = {}) {
  const lines = [], add = (ok, item, text) => lines.push({ ok, item, text });
  const d = dims(png), kb = statSync(png).size / 1024, white = whiteRatio(png), box = contentBox(png);
  if (o.width) add(d.width === o.width || d.width === o.width - 15, 'width', `그림 ${d.width}×${d.height}, 요청 ${o.width}${d.width === o.width - 15 ? ' (세로 스크롤바만큼 좁음: 전체 페이지 캡처면 정상)' : ''}`);
  else add(true, 'width', `그림 ${d.width}×${d.height}`);
  const flat = Number(magick(png, '-alpha', 'off', '-format', '%[fx:standard_deviation]', 'info:')) === 0, blank = flat || white >= 0.995;
  add(!blank, 'blank', `파일 ${kb.toFixed(1)}KB, 흰 비율 ${white.toFixed(3)}${blank ? ': 빈 그림(한 색뿐), 대상을 화면에 들여오거나 raw CDP로 다시 찍기' : ''}`);
  const low = !blank && box.y + box.height < d.height * 0.6 && d.height > 200;
  if (!blank) add(!low, 'content', `내용 영역 ${box.width}×${box.height}+${box.x}+${box.y}${low ? ': 아래 40% 넘게 빈 배경 (짧은 화면 여백이면 높이를 줄이거나 자르기, 위 일부만 그렸으면 raw CDP로 다시)' : ''}`);
  if (o.zoom) { const t = tiled(png, o); add(!t.across && !t.down, 'tile', t.across || t.down ? `타일 그림 (${[t.across && '가로', t.down && '세로'].filter(Boolean).join('·')}): 왼쪽 위 한 칸만 잘라 키우기` : '타일 아님'); }
  if (o.bands) { const r = repeats(png, o.bands); add(!r, 'repeat', r ? `첫 ${o.bands}px 조각이 반복됨: fullPage 대신 창 높이를 문서 높이로 맞춰 다시` : '반복 조각 없음'); }
  if (o.same) { const n = diff(png, o.same); add(n === 0, 'still', n === 0 ? '두 장이 같음: 멈춘 화면' : `두 장이 ${n}px 다름: 아직 움직임(끝내 안 멈추면 「멈추지 않음」으로 보고)`); }
  return lines;
}

const isCli = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isCli) {
  const a = process.argv.slice(2), opt = n => { const i = a.indexOf(n); return i < 0 ? undefined : a[i + 1]; };
  const num = n => (opt(n) === undefined ? undefined : Number(opt(n)));
  const files = a.filter((x, i) => !x.startsWith('--') && !(i > 0 && a[i - 1].startsWith('--') && a[i - 1] !== '--json'));
  if (!files.length) { console.error('usage: node check-shot.mjs <png...> [--width 1440] [--zoom 0.9 --height 900] [--bands 844] [--same <png>] [--json]'); process.exit(2); }
  let bad = 0; const all = {};
  for (const f of files) {
    try { all[f] = check(f, { width: num('--width'), zoom: num('--zoom'), height: num('--height'), bands: num('--bands'), same: opt('--same') }); }
    catch (e) { console.error(`check-shot: ${e.message.split('\n')[0]}`); process.exit(2); }
    bad += all[f].filter(l => !l.ok).length;
  }
  if (a.includes('--json')) console.log(JSON.stringify(all, null, 2));
  else for (const [f, ls] of Object.entries(all)) { console.log(f); for (const l of ls) console.log(`  ${l.ok ? 'ok' : 'NG'} ${l.item}: ${l.text}`); }
  process.exit(bad ? 1 : 0);
}
