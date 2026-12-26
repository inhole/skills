#!/usr/bin/env node
// Checks a capture after it is taken (SKILL.md "찍은 뒤 확인"). Needs ImageMagick 7 (`magick`); no other dependency.
// Usage: node check-shot.mjs <png...> [--width 1440] [--zoom 0.9 --height 900] [--bands 844] [--same <png>] [--frames "x,y,w,h x,y,w,h"] [--json]
//   --width   the asked width: the picture must be this wide (a full-page shot 15px narrower, the scrollbar, is noted, not failed;
//             1px off, a zoomed profile whose width×zoom is not whole, is 확인)
//             A tiled picture (the screen repeated across and down, seen in zoomed profiles) is always looked for, no zoom needed.
//   --zoom    browser zoom of the profile when the picture came out wider than asked (references/zoom-profile.md); needs --width. Compares at that
//             zoom's distance as well; the picture width is then not judged, check innerWidth instead
//   --height  the height h given to fit(w, h) before multiplying by the zoom (default: picture height)
//   --bands   long capture at any width: the window height before it was enlarged (900, phone 844); the top of the picture again further down
//             (at that height or, in a zoomed profile, another) means the capture repeated instead of going on
//   --frames  where the iframes are in the picture (ready.js `frames[].rect`): a frame of one flat colour was shot before it was drawn (NG);
//             mostly white or empty below is for you to look at. Not with --zoom (the picture is not at CSS px scale)
//   --same    a second shot taken the same way: identical means the page had stopped moving; only faint differences are named as a colour shift,
//             and a shot that is the other's top left enlarged is named (the first shot after a timed-out one)
// Prints one line per check (ok, 확인 = look yourself, NG) and exits 1 when any line is NG. Passing does not replace opening the picture to see the target is all in.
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
// Number of pixels that differ (fuzz 2% by default) between two areas; 0 = the same.
export const diff = (a, b, fuzz = '2%') => Number.parseFloat(magick('compare', '-metric', 'AE', '-fuzz', fuzz, a, b, 'null:').split(/\s/)[0]);
export const regionDiff = (a, b, [x, y, w, h]) => diff(crop(a, w, h, x, y), crop(b, w, h, x, y));
// Pixels darker than 30% grey in an area: text; the mask box (#9aa0a6) and white are lighter.
export const dark = (png, [x, y, w, h]) => Math.round(Number(magick(crop(png, w, h, x, y), '-alpha', 'off', '-colorspace', 'Gray', '-threshold', '30%', '-negate', '-format', '%[fx:mean*w*h]', 'info:')));
export const rgb = (png, x, y) => (magick(crop(png, 1, 1, x, y), '-depth', '8', '-colorspace', 'sRGB', 'txt:-').match(/\((\d+(?:\.\d+)?),(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)/) ?? []).slice(1, 4).map(Number);
export const near = (a, hex, tol = 64) => { const c = hex.replace('#', '').match(/../g).map(h => parseInt(h, 16)); return a.length === 3 && a.every((v, i) => Math.abs(v - c[i]) <= tol); };
export const whiteRatio = png => Number(magick(png, '-alpha', 'off', '-fuzz', '2%', '-fill', 'black', '+opaque', 'white', '-format', '%[fx:mean]', 'info:'));
// Box around everything that is not the background colour (taken from the corners).
export const contentBox = png => { const [w, h, x, y] = magick(png, '-alpha', 'off', '-fuzz', '2%', '-trim', '-format', '%w %h %X %Y', 'info:').split(/\s+/).map(Number.parseFloat); return { x, y, width: w, height: h }; };
// Zoom-corrected shots can repeat the screen every width×zoom across and height×zoom down (SKILL.md, zoom profile).
// The width is rounded up, or down for a max-width edge (zoom-profile.md fit), so both distances are tried.
export function tiled(png, { width, zoom, height }) {
  const d = dims(png), x = (width * zoom).toFixed(2), X = Math.floor(x), Y = Math.round((height ?? d.height) * zoom), out = { across: false, down: false };
  out.across = [X, Math.ceil(x)].some(p => p + 200 <= d.width && diff(crop(png, 200, 80, 0, 0), crop(png, 200, 80, p, 0)) === 0);
  if (Y + 80 <= d.height) out.down = diff(crop(png, X, 80, 0, 0), crop(png, X, 80, 0, Y)) === 0;
  return out;
}
// A long capture can repeat its top further down: fullPage repeats the first window height, a zoomed profile repeats at another height
// (window or document height × or ÷ the zoom), so every distance from half the window height is tried. Returns that distance, 0 = no repeat.
// shortcut: not judged are a last piece under 80px (looking down) or a tenth of the distance, a zoom of 50% or less, and a repeat that leaves out the top; widen when one is reported.
// `turned` looks across instead of down (the picture is turned on its diagonal first); `minEdges` is how many edges the piece must hold.
export function repeats(png, band, { turned = false, minEdges = 8 } = {}) {
  const d = dims(png), [width, height] = turned ? [d.height, d.width] : [d.width, d.height], W = width * 3;
  const r = spawnSync('magick', [png, '-alpha', 'off', ...(turned ? ['-transpose'] : []), '-depth', '8', 'rgb:-'], { maxBuffer: Infinity });
  if (r.error || r.status !== 0) throw new Error(`magick rgb: ${r.error?.message ?? r.stderr}`);
  const px = r.stdout, exact = (i, j) => px.compare(px, j * W, (j + 1) * W, i * W, (i + 1) * W) === 0;
  const rows = (n, f) => { for (let i = 0; i < n; i++) if (!f(i)) return false; return true; };
  // A first screen that is itself one colour or one card over and over proves nothing.
  const first = Math.min(band, height);
  for (let q = 1; q <= first / 2; q++) if (rows(first - q, i => exact(i, i + q))) return 0;
  const edges = []; for (let i = 1; i < height; i++) if (!exact(i - 1, i)) edges.push(i);
  for (let p = Math.ceil(band / 2); p < height; p++) {
    const n = Math.min(p, height - p);
    if (n < Math.max(turned ? 0 : 80, p / 10)) break; // across a phone width the second piece is only 78px (zoom 80%) or 39px (90%)
    // The piece must hold an edge (blank against blank proves nothing); that row goes first, almost every distance fails there. A few edges only
    // (a bar, a box) can match by chance unless it is the window height itself. Exact pixels: a pale gradient is within any tolerance of itself.
    if (!(edges[0] < n && exact(edges[0], edges[0] + p) && (p === band || edges.filter(i => i < n).length >= minEdges) && rows(n, i => exact(i, i + p)))) continue;
    // The piece itself a pattern over and over (dots, a grid, a calendar with something else only in the middle) proves nothing either.
    let pattern = false; for (let q = 1; q <= n / 2 && !pattern; q++) pattern = rows(n - q, i => exact(i, i + q));
    if (!pattern) return p;
  }
  return 0;
}

// A tile whatever the zoom: the top left comes back both further right and further down. Both are asked for, so a list or a card grid passes
// and two edges are enough (at a zoom of 90% the second piece is a thin strip, often a margin and one box).
// shortcut: a zoom over about 91% (the second piece is under a tenth) or under 50% is not found; --zoom compares at the known distance instead.
export function tiledAnyZoom(png) {
  const { width, height } = dims(png), across = repeats(png, width, { turned: true, minEdges: 2 }), down = across && repeats(png, Math.min(800, height), { minEdges: 2 });
  return down ? { across, down } : null;
}

// How many times larger `a` shows the top left of `b` (the first shot after one that timed out), 0 = it does not. The scale is the Retina 2 times the
// browser zoom (1.6 at 80% with zoom-profile.md fix 2). Shrunk back, `a` must differ from that corner in under 1% of its pixels, and in under a tenth
// of the share the two shots differ in; a flat corner proves nothing.
// shortcut: only these zooms; add one when it is reported.
export function enlarged(a, b) {
  const { width: w, height: h } = dims(a), d = dims(b);
  if (d.width !== w || d.height !== h) return 0;
  const limit = Math.min(0.01, diff(a, b, '25%') / (w * h) / 10);
  return [1, 0.9, 0.8, 0.75, 0.67, 1.1, 1.25, 1.5].map(z => 2 * z).find(k => {
    const x = Math.round(w / k), y = Math.round(h / k), corner = crop(b, x, y, 0, 0);
    if (Number(magick(corner, '-alpha', 'off', '-format', '%[fx:standard_deviation]', 'info:')) < 0.01) return false;
    return Number.parseFloat(magick('compare', '-metric', 'AE', '-fuzz', '25%', '(', a, '-resize', `${x}x${y}!`, ')', corner, 'null:')) / (x * y) < limit;
  }) ?? 0;
}

export function check(png, o = {}) {
  // warn: printed as 확인, not counted as NG (a judgement call: design whitespace, a long picture to open in pieces).
  const lines = [], add = (ok, item, text, warn = false) => lines.push({ ok, item, text, ...(warn ? { warn } : {}) });
  const d = dims(png), kb = statSync(png).size / 1024, white = whiteRatio(png), box = contentBox(png);
  if (o.width && o.zoom) add(true, 'width', `그림 ${d.width}×${d.height}: 배율 보정 그림은 폭이 넓게 나온다. 배치 폭은 innerWidth·scrollWidth로 확인`);
  else if (o.width && Math.abs(d.width - o.width) === 1) add(true, 'width', `그림 ${d.width}×${d.height}, 요청 ${o.width}: 1px 차이. 배율 프로필이면 폭×배율이 정수가 아니어서 생긴다(찍은 화면에서 matchMedia로 원하는 규칙이 걸렸는지 확인), 배율 100%면 폭을 다시 맞춰 찍기`, true);
  else if (o.width) add(d.width === o.width || d.width === o.width - 15, 'width', `그림 ${d.width}×${d.height}, 요청 ${o.width}${d.width === o.width - 15 ? ' (세로 스크롤바만큼 좁음: 전체 페이지 캡처면 정상)' : ''}`);
  else add(true, 'width', `그림 ${d.width}×${d.height}`);
  // Blank = one flat colour, or fewer than 500 non-white pixels (a sparse but real page, e.g. 1440×900 with a few lines, has thousands).
  const flat = Number(magick(png, '-alpha', 'off', '-format', '%[fx:standard_deviation]', 'info:')) === 0, blank = flat || (1 - white) * d.width * d.height < 500;
  add(!blank, 'blank', `파일 ${kb.toFixed(1)}KB, 흰 비율 ${white.toFixed(3)}${blank ? ': 빈 그림, 대상을 화면에 들여오거나 raw CDP로 다시 찍기' : white > 0.9 ? ' (흰 영역이 많음: 그림을 열어 위 일부만 그려졌는지 확인)' : ''}`);
  const low = !blank && box.y + box.height < d.height * 0.6 && d.height > 200;
  if (!blank) add(true, 'content', `내용 영역 ${box.width}×${box.height}+${box.x}+${box.y}${low ? ': 아래 40% 넘게 빈 배경 (짧은 화면 여백이면 높이를 줄이거나 자르기, 위 일부만 그렸으면 raw CDP로 다시, 디자인 여백이면 그대로 두고 보고)' : ''}`, low);
  // Opening the picture: Claude shrinks a long side over 2576px (older models 1568) and the API refuses a side over 8000px.
  const long = Math.max(d.width, d.height);
  if (long > 2576) add(true, 'open', `긴 변 ${long}px: 줄여 보이므로 잘라서 연다 (magick <png> -crop ${d.width}x2000 +repage part-%02d.png)${long > 8000 ? ', 통째로는 열지 않는다(8000px 넘음)' : ''}${long > 16384 ? '. 16384px 넘는 캡처는 반복·깨짐이 날 수 있어 나눠 찍기' : ''}`, true);
  const any = tiledAnyZoom(png), t = o.zoom ? tiled(png, o) : {}, sides = [t.across && '가로', t.down && '세로'].filter(Boolean).join('·');
  add(!any && !sides, 'tile', any ? `타일 그림 (맨 위 왼쪽이 오른쪽 ${any.across}px, 아래 ${any.down}px에서 되풀이): 그림을 열어 화면이 정말 되풀이됐으면 다시 찍거나 왼쪽 위 ${any.across}×${any.down} 한 칸만 잘라 키우기` : sides ? `타일 그림 (${sides}): 왼쪽 위 한 칸만 잘라 키우기` : '타일 아님');
  if (o.bands) { const r = repeats(png, o.bands); add(!r, 'repeat', r ? `맨 위가 ${r}px 아래에서 반복됨: fullPage 대신 창 높이를 문서 높이로 맞춰 다시${r === o.bands ? '' : ' (창 높이와 다름: 배율 프로필이면 references/zoom-profile.md, 똑같은 카드·띠가 이어지는 화면이면 정상이니 그림을 열어 확인)'}` : '반복 조각 없음'); }
  for (const f of o.frames ?? []) {
    // Only the part inside the picture; a frame wholly outside it is not in this shot.
    const x = Math.max(0, f[0]), y = Math.max(0, f[1]), w = Math.min(d.width, f[0] + f[2]) - x, h = Math.min(d.height, f[1] + f[3]) - y;
    if (w <= 0 || h <= 0) continue;
    const area = crop(png, w, h, x, y), at = `iframe ${w}×${h}+${x}+${y}`;
    // The flat test looks 16px inside: a border, rounded corners or a rounded coordinate must not make an empty frame look drawn.
    const m = Math.min(16, Math.floor(w / 4), Math.floor(h / 4)), inner = crop(png, w - 2 * m, h - 2 * m, x + m, y + m);
    if (Number(magick(inner, '-alpha', 'off', '-format', '%[fx:standard_deviation]', 'info:')) === 0) { add(false, 'frame', `${at}: 한 가지 색뿐, 덜 그려진 채 찍힘. 준비 확인 뒤 다시 찍기`); continue; }
    const fw = whiteRatio(area), b = contentBox(area), thin = fw > 0.9 || (b.y + b.height < h * 0.6 && h > 200);
    add(true, 'frame', `${at}: 흰 비율 ${fw.toFixed(3)}${thin ? ', 빈 곳이 많음: 그 iframe 주소를 따로 열어 견주고, 다르면 준비 확인 뒤 다시 찍기' : ''}`, thin);
  }
  if (o.same) {
    const n = diff(png, o.same), tint = n > 0 && diff(png, o.same, '10%') === 0, [one, two] = n > 0 && !tint ? [enlarged(png, o.same), enlarged(o.same, png)] : [0, 0];
    add(n === 0, 'still', n === 0 ? '두 장이 같음: 멈춘 화면' : one || two ? `${one ? '첫 장' : '둘째 장'}이 ${one || two}배로 확대돼 왼쪽 위만 찍힘(시간 초과 뒤 첫 그림): 그 장은 버리고 다른 장을 쓴다` : tint ? `두 장이 ${n}px 다르지만 모두 10% 안의 옅은 차이: 색이 전체로 밀렸거나 일부만 옅게 바뀜(바뀌지 않은 곳의 색부터 견주고 두 장을 이어서 다시 찍기)` : `두 장이 ${n}px 다름: 아직 움직임(끝내 안 멈추면 「멈추지 않음」으로 보고)`);
  }
  return lines;
}

const isCli = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isCli) {
  const a = process.argv.slice(2), opt = n => { const i = a.indexOf(n); return i < 0 ? undefined : a[i + 1]; };
  const num = n => (opt(n) === undefined ? undefined : Number(opt(n)));
  const VALUED = ['--width', '--zoom', '--height', '--bands', '--same', '--frames'], stop = m => { console.error(`check-shot: ${m}`); process.exit(2); };
  const unknown = a.filter(x => x.startsWith('--') && ![...VALUED, '--json'].includes(x)), empty = VALUED.filter(n => a.includes(n) && (!opt(n) || opt(n).startsWith('--')));
  if (unknown.length) stop(`unknown argument ${unknown.join(', ')} (known: ${VALUED.join(' ')} --json, the value after a space)`);
  if (empty.length) stop(`${empty.join(', ')} needs a value`);
  const wrong = ['--width', '--zoom', '--height', '--bands'].filter(n => a.includes(n) && !(num(n) > 0));
  if (wrong.length) stop(`${wrong.join(', ')} needs a number above 0`);
  if (a.includes('--zoom') && !a.includes('--width')) stop('--zoom needs --width too (the asked width, e.g. --width 1440 --zoom 0.9 --height 900)');
  if (a.includes('--height') && !a.includes('--zoom')) stop('--height is only used with --zoom');
  if (num('--zoom') < 0.25 || num('--zoom') > 5) stop('--zoom is a ratio from 0.25 to 5 (80% is 0.8)');
  const frames = opt('--frames')?.split(' ').filter(Boolean).map(r => r.split(',').map(Number));
  if (frames?.some(r => r.length !== 4 || !r.every(Number.isFinite)) || (frames && opt('--zoom'))) { console.error('check-shot: --frames takes "x,y,w,h x,y,w,h" and not --zoom'); process.exit(2); }
  const files = a.filter((x, i) => !x.startsWith('--') && !(i > 0 && a[i - 1].startsWith('--') && a[i - 1] !== '--json'));
  if (!files.length) { console.error('usage: node check-shot.mjs <png...> [--width 1440] [--zoom 0.9 --height 900] [--bands 844] [--same <png>] [--frames "x,y,w,h …"] [--json]'); process.exit(2); }
  let bad = 0; const all = {};
  for (const f of files) {
    try { all[f] = check(f, { width: num('--width'), zoom: num('--zoom'), height: num('--height'), bands: num('--bands'), same: opt('--same'), frames }); }
    catch (e) { console.error(`check-shot: ${e.message.split('\n')[0]}`); process.exit(2); }
    bad += all[f].filter(l => !l.ok).length;
  }
  if (a.includes('--json')) console.log(JSON.stringify(all, null, 2));
  else for (const [f, ls] of Object.entries(all)) { console.log(f); for (const l of ls) console.log(`  ${!l.ok ? 'NG' : l.warn ? '확인' : 'ok'} ${l.item}: ${l.text}`); }
  process.exit(bad ? 1 : 0);
}
