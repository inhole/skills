#!/usr/bin/env node
// Picture layer: broken captures that no fixture reproduces on demand (they depend on the profile and the display), drawn with `magick`
// and judged by one version's scripts/check-shot.mjs. No browser. See README.md.
// Usage: node evals/pictures.mjs [--skill <browser-capture-tips folder>]     exit 1 when a case is missed or a normal picture is NG
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// A made-up list page: header, then cards 150px apart whose two text bars differ in width from card to card (`same`: all equal).
const page = (w, h, { header = true, same = false } = {}) => {
  const box = (c, x, y, bw, bh) => ['-fill', c, '-draw', `rectangle ${x},${y} ${x + bw - 1},${y + bh - 1}`], top = header ? 64 : 0, out = ['-size', `${w}x${h}`, 'xc:#f4f5f7'];
  if (header) out.push(...box('#204080', 0, 0, w, 64), ...box('#ffffff', 24, 24, 120, 16));
  for (let i = 0, y = top + 20; y < h; i++, y += 150) {
    const k = same ? 0 : i;
    out.push(...box('#ffffff', 24, y, w - 48, 130), ...box('#223344', 44, y + 24, 80 + (k * 37) % 101, 14), ...box('#667788', 44, y + 60, 120 + (k * 53) % 149, 12));
  }
  return out;
};
// A phone screen: the same page with a tab bar of four marks fixed at the bottom.
const phone = (w, h, o) => [...page(w, h, o), '-fill', 'white', '-draw', `rectangle 0,${h - 60} ${w - 1},${h - 1}`, '-fill', '#667788', '-draw', [0, 1, 2, 3].map(i => `rectangle ${Math.round(w * (i + 0.5) / 4) - 10},${h - 40} ${Math.round(w * (i + 0.5) / 4) + 9},${h - 21}`).join(' ')];
const tile = (w, h, cw, ch, draw = page) => mk => ['-size', `${w}x${h}`, `tile:${mk('cell', draw(cw, ch))}`];
const TINT = ['-color-matrix', '0.97 0 0 0 1 0 0 0 0.94']; // the whole picture shifted a little, as by another display colour profile

// and: the second shot for --same, made from the first (a list) or on its own (a function).
// ng: the items that must be NG (none = a normal picture); say: text the NG line must have.
export const CASES = [
  { id: 'PC-900', why: '#170 1440×900 창 조각이 그대로 되풀이', make: tile(1440, 3000, 1440, 900), o: { width: 1440, bands: 900 }, ng: ['repeat'] },
  { id: 'PC-zoom80', why: '#170 배율 80%: 조각이 1152×720', make: tile(1440, 3000, 1152, 720), o: { width: 1440, bands: 900 }, ng: ['tile', 'repeat'] },
  { id: 'PC-zoom80-wide', why: '#170 배율 80% 보정 없음: 조각이 1800×1125', make: tile(1800, 3000, 1800, 1125), o: { bands: 900 }, ng: ['repeat'] },
  { id: 'PC-zoom80-tall', why: '#170 배율 80%, 창을 문서 높이 3000으로 키움: 조각이 1152×2400이라 아래 600px만 되풀이', make: tile(1440, 3000, 1152, 2400), o: { width: 1440, bands: 900 }, ng: ['tile', 'repeat'] },
  { id: 'PC-short', why: '#170 문서가 창의 두 배보다 짧음', make: tile(1440, 1500, 1440, 900), o: { width: 1440, bands: 900 }, ng: ['repeat'] },
  { id: 'PH-844', why: '휴대폰 첫 화면 반복', make: tile(390, 3000, 390, 844), o: { width: 390, bands: 844 }, ng: ['repeat'] },
  // Tiles judged without --zoom: whoever took the shot may not know the profile is zoomed.
  { id: 'TILE-80', why: '배율 80% 타일, 배율을 안 알림', make: tile(1440, 1000, 1152, 800), o: { width: 1440 }, ng: ['tile'] },
  { id: 'TILE-80-wide', why: '배율 80% 타일, 자르기 전 넓은 그림', make: tile(1800, 1125, 1152, 720), o: {}, ng: ['tile'] },
  { id: 'TILE-90', why: '배율 90% 타일', make: tile(1440, 900, 1296, 810), o: { width: 1440 }, ng: ['tile'] },
  { id: 'TILE-80-tall', why: '배율 80% 타일, 긴 캡처', make: tile(1440, 2200, 1152, 1760), o: { width: 1440 }, ng: ['tile'] },
  { id: 'TILE-390-80', why: '#198 휴대폰 390 폭, 배율 80%: 조각이 312×675', make: tile(390, 844, 312, 675, phone), o: { width: 390 }, ng: ['tile'] },
  { id: 'TILE-390-90', why: '#198 휴대폰 390 폭, 배율 90%: 오른쪽 조각이 39px뿐', make: tile(390, 844, 351, 760, phone), o: { width: 390 }, ng: ['tile'] },
  { id: 'TILE-390-80-tall', why: '#198 휴대폰 390 폭 긴 캡처, 배율 80%', make: tile(390, 2000, 312, 1600, phone), o: { width: 390 }, ng: ['tile'] },
  { id: 'TINT', why: '#176 같은 화면, 색만 전체로 조금 밀림', make: () => page(1440, 900), and: TINT, o: { width: 1440 }, ng: ['still'], say: /색이 전체로 밀렸거나/ },
  { id: 'MOVED', why: '#176 실제로 움직인 두 장은 색 밀림이라 하지 않음', make: () => page(1440, 900), and: ['-roll', '+0+6'], o: { width: 1440 }, ng: ['still'], say: /아직 움직임/ },
  // #190: the first shot after a timed-out one is drawn enlarged (twice, on a Retina screen), top left only, at the right picture size. One picture cannot tell; the next shot can.
  { id: 'DOUBLED', why: '#190 시간 초과 뒤 첫 그림만 2배로 확대, 왼쪽 위만', make: () => [...page(1440, 900), '-resize', '200%', '-crop', '1440x900+0+0', '+repage'], and: () => page(1440, 900), o: { width: 1440 }, ng: ['still'], say: /첫 장이 2배로 확대/ },
  { id: 'DOUBLED-390', why: '#190 390 폭, 확대된 쪽이 둘째 장', make: () => page(390, 844), and: ['-resize', '200%', '-crop', '390x844+0+0', '+repage'], o: { width: 390 }, ng: ['still'], say: /둘째 장이 2배로 확대/ },
  { id: 'DOUBLED-zoom80', why: '#190 배율 80% 대처 2: 1.6배', make: () => [...page(1440, 900), '-resize', '160%', '-crop', '1440x900+0+0', '+repage'], and: () => page(1440, 900), o: { width: 1440 }, ng: ['still'], say: /첫 장이 1\.6배로 확대/ },
  { id: 'LOADED', why: '#190 빈 화면 뒤 내용이 뜬 두 장은 확대라 하지 않음', make: () => ['-size', '1440x900', 'xc:#f4f5f7', '-fill', '#204080', '-draw', 'rectangle 0,0 1439,3'], and: () => page(1440, 900), o: { width: 1440 }, ng: ['still'], say: /아직 움직임/ },
  { id: 'OTHER', why: '#190 카드 내용이 바뀐 두 장은 확대라 하지 않음', make: () => page(1440, 900), and: () => page(1440, 900, { same: true }), o: { width: 1440 }, ng: ['still'], say: /아직 움직임/ },
  { id: 'OK-list', why: '비슷한 카드 목록(글자만 다름)', make: () => page(1440, 3000), o: { width: 1440, bands: 900 }, ng: [] },
  { id: 'OK-same-cards', why: '머리 아래 똑같은 카드', make: () => page(1440, 3000, { same: true }), o: { width: 1440, bands: 900 }, ng: [] },
  { id: 'OK-no-header', why: '머리 없이 맨 위부터 똑같은 카드', make: () => page(1440, 3000, { header: false, same: true }), o: { width: 1440, bands: 900 }, ng: [] },
  { id: 'OK-grid', why: '똑같은 카드 네 열 여섯 줄(스켈레톤 판)', make: () => ['-size', '1440x900', 'xc:white', '-fill', '#ddd', '-draw', Array.from({ length: 24 }, (_, i) => `rectangle ${20 + (i % 4) * 360},${20 + Math.floor(i / 4) * 150} ${339 + (i % 4) * 360},${139 + Math.floor(i / 4) * 150}`).join(' ')], o: { width: 1440 }, ng: [] },
  // A pattern all over with one different thing in the middle: the edges match at the pattern's distance without being a tile.
  { id: 'OK-dots', why: '점무늬 배경 가운데 카드', make: mk => ['-size', '1440x900', `tile:${mk('cell', ['-size', '20x20', 'xc:white', '-fill', '#c5cad3', '-draw', 'rectangle 9,9 11,11'])}`, '-fill', 'white', '-draw', 'rectangle 530,290 909,609', '-fill', '#222', '-draw', 'rectangle 560,320 700,340'], o: { width: 1440 }, ng: [] },
  { id: 'OK-checker', why: '체크무늬 배경 가운데 창', make: () => ['-size', '1440x900', 'pattern:checkerboard', '-fill', 'white', '-draw', 'rectangle 500,250 939,649', '-fill', '#222', '-draw', 'rectangle 540,300 740,320'], o: { width: 1440 }, ng: [] },
  { id: 'OK-calendar', why: '일정 하나 있는 빈 달력', make: () => ['-size', '1440x900', 'xc:white', '-fill', '#ccc', '-draw', [...Array.from({ length: 8 }, (_, i) => `rectangle ${i * 200},0 ${i * 200},899`), ...Array.from({ length: 6 }, (_, i) => `rectangle 0,${i * 150} 1439,${i * 150}`)].join(' '), '-fill', '#36c', '-draw', 'rectangle 610,470 779,493'], o: { width: 1440 }, ng: [] },
  { id: 'OK-seats', why: '가운데 자리만 고른 좌석 배치도', make: () => ['-size', '1440x900', 'xc:white', ...Array.from({ length: 96 }, (_, i) => [i % 12, Math.floor(i / 12)]).flatMap(([x, y]) => ['-fill', y > 2 && y < 5 && x > 4 && x < 8 ? '#36d' : '#ddd', '-draw', `rectangle ${30 + x * 120},${30 + y * 120} ${119 + x * 120},${Math.min(899, 119 + y * 120)}`])], o: { width: 1440 }, ng: [] },
  { id: 'OK-padded', why: '배율 80%에서 page.screenshot: 내용 1440×900에 오른쪽·아래가 빈 1800×1125', make: () => [...page(1440, 900), '-background', 'white', '-extent', '1800x1125'], o: {}, ng: [] },
  { id: 'OK-phone-list', why: '휴대폰 비슷한 카드 목록', make: () => page(390, 3000), o: { width: 390, bands: 844 }, ng: [] },
  { id: 'OK-phone-tabs', why: '#198 고정 머리와 아래 탭 막대가 있는 휴대폰 화면', make: () => phone(390, 844), o: { width: 390 }, ng: [] },
  { id: 'OK-phone-tabs-long', why: '#198 같은 화면을 길게, 똑같은 카드', make: () => phone(390, 3000, { same: true }), o: { width: 390, bands: 844 }, ng: [] },
  { id: 'OK-phone-grid', why: '#198 휴대폰 똑같은 상품 칸 세 열', make: () => ['-size', '390x2000', 'xc:white', '-fill', '#204080', '-draw', 'rectangle 0,0 389,55', '-fill', '#ddd', '-draw', Array.from({ length: 48 }, (_, i) => `rectangle ${15 + (i % 3) * 125},${72 + Math.floor(i / 3) * 125} ${124 + (i % 3) * 125},${181 + Math.floor(i / 3) * 125}`).join(' ')], o: { width: 390, bands: 844 }, ng: [] },
  { id: 'OK-margins', why: '위아래가 빈 여백인 짧은 글', make: () => ['-size', '1440x1000', 'xc:white', '-fill', '#222', '-draw', Array.from({ length: 24 }, (_, i) => `rectangle 100,${120 + i * 32} ${600 + (i * 97) % 500},${134 + i * 32}`).join(' ')], o: { width: 1440, bands: 900 }, ng: [] },
  { id: 'OK-gradient', why: '옅은 대각 그라데이션 바탕, 위아래 여백', make: () => ['-size', '1440x3000', '-define', 'gradient:angle=135', 'gradient:#eff6ff-#eef2ff', '-fill', '#222', '-draw', Array.from({ length: 70 }, (_, i) => `rectangle 100,${320 + i * 32} ${600 + (i * 97) % 500},${334 + i * 32}`).join(' ')], o: { width: 1440, bands: 900 }, ng: [] },
];

export function run(check) {
  const tmp = mkdtempSync(join(tmpdir(), 'capture-tips-pic-'));
  try {
    return CASES.map(c => {
      const mk = (n, a) => { const f = join(tmp, `${c.id}-${n}.png`); execFileSync('magick', [...a, f]); return f; };
      const png = mk('a', c.make(mk)), ls = check(png, { ...c.o, ...(c.and ? { same: mk('b', typeof c.and === 'function' ? c.and() : [png, ...c.and]) } : {}) }).filter(l => !l.ok);
      const pass = ls.map(l => l.item).join() === c.ng.join() && (!c.say || c.say.test(ls[0].text));
      return { ...c, pass, got: ls.map(l => `${l.item}: ${l.text}`).join('; ') || 'NG 없음' };
    });
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const i = process.argv.indexOf('--skill'), skill = i < 0 ? join(dirname(fileURLToPath(import.meta.url)), '..') : resolve(process.argv[i + 1]);
  const rows = run((await import(pathToFileURL(join(skill, 'scripts/check-shot.mjs')).href)).check), n = f => rows.filter(f).length;
  for (const r of rows) console.log(`  ${r.pass ? 'ok' : r.ng.length ? 'MISSED' : 'FALSE POSITIVE'} ${r.id} (${r.why}): ${r.got}`);
  console.log(`picture layer: caught ${n(r => r.ng.length && r.pass)}/${n(r => r.ng.length)}, false positives ${n(r => !r.ng.length && !r.pass)}/${n(r => !r.ng.length)}`);
  process.exit(rows.every(r => r.pass) ? 0 : 1);
}
