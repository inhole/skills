#!/usr/bin/env node
// reg-cli로 before/after 비교 → <out>/diff/, <out>/compare.json (--report일 때만 <out>/report/index.html 겹쳐 보기)
// 사용: node compare.mjs <out> [--threshold 0.1] [--report]
// compare.json: {changed:[{id, diffRate, bbox:{x,y,w,h}(퍼센트)}], new:[id], deleted:[id], passed:[id]}
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const out = process.argv[2];
if (!out) { console.error('사용: node compare.mjs <out> [--threshold 0.1] [--report]'); process.exit(2); }
const ti = process.argv.indexOf('--threshold');
const threshold = ti > 0 ? process.argv[ti + 1] : '0.1';
const here = dirname(fileURLToPath(import.meta.url));
const reg = join(here, '..', '..', 'node_modules', '.bin', 'reg-cli'); // 의존성은 스킬 폴더에 한 벌
const jsonPath = join(out, 'reg.json');
const withReport = process.argv.includes('--report');
// 지난 실행의 리포트가 남아 있으면 build.py가 옛 리포트를 부록으로 붙이므로 지운다.
if (!withReport) rmSync(join(out, 'report'), { recursive: true, force: true });

const browser = await chromium.launch(process.env.CAPTURE_CHANNEL === 'chromium' ? {} : { channel: process.env.CAPTURE_CHANNEL ?? 'chrome' });
const page = await browser.newPage();
const uri = p => 'data:image/png;base64,' + readFileSync(p).toString('base64');

// mask: capture.mjs가 적은 두 쪽 상자(<out>/mask/<side>-<id>.json)를 합쳐 두 캡처에 같은 색으로 칠한다(원본 PNG를 덮어씀, 여러 번 돌려도 같음).
// 데이터 길이가 달라 상자 크기가 쪽마다 달라도 합친 상자는 같으므로 그 영역은 비교에서 빠진다.
const maskDir = join(out, 'mask');
const maskIds = existsSync(maskDir) ? [...new Set(readdirSync(maskDir).map(f => f.replace(/^(before|after)-|\.json$/g, '')))] : [];
for (const mid of maskIds) {
  const boxes = ['before', 'after'].flatMap(side => { const f = join(maskDir, `${side}-${mid}.json`); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : []; });
  for (const side of ['before', 'after']) {
    const png = join(out, side, `${mid}.png`);
    if (!existsSync(png)) continue;
    const painted = await page.evaluate(async ([src, boxes]) => {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
      const c = new OffscreenCanvas(img.width, img.height); const x = c.getContext('2d');
      x.drawImage(img, 0, 0); x.fillStyle = '#FF00FF';
      for (const b of boxes) x.fillRect(b.x, b.y, b.w, b.h);
      const blob = await c.convertToBlob({ type: 'image/png' });
      return new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(blob); }); // 큰 캡처도 스택을 넘지 않게
    }, [uri(png), boxes]);
    writeFileSync(png, Buffer.from(painted, 'base64'));
  }
}

// reg-cli는 바뀐 화면이 있으면 종료 코드 1이라 status로 따로 본다.
try {
  execFileSync(reg, [join(out, 'after'), join(out, 'before'), join(out, 'diff'),
    ...(withReport ? ['-R', join(out, 'report', 'index.html')] : []), '-J', jsonPath, '-M', threshold, '-A'], { stdio: 'inherit' });
} catch (e) {
  if (!existsSync(jsonPath)) throw e;
}
// reg-cli 리포트 번들에 U+FFFD 글자가 그대로 들어 있어 게시가 거절된다. 스크립트 안은 \uFFFD, 밖은 &#xFFFD;로 같은 뜻을 유지해 바꾼다.
const reportPath = join(out, 'report', 'index.html');
if (withReport && existsSync(reportPath)) {
  writeFileSync(reportPath, readFileSync(reportPath, 'utf8').replace(/(<script[\s\S]*?<\/script>)|\uFFFD/g, (m, script) => script ? script.replaceAll('\uFFFD', '\\uFFFD') : '&#xFFFD;'));
}
const regJson = JSON.parse(readFileSync(jsonPath, 'utf8'));
const id = f => f.replace(/\.png$/, '');

// 바뀐 곳의 테두리 상자: 두 캡처를 브라우저 canvas에 올려 다른 픽셀의 최소·최대 좌표를 잰다.
// shortcut: 상자 하나로 묶는다(떨어진 두 곳이 바뀌면 큰 상자 하나), 여러 상자가 필요해지면 영역 묶기로 바꾼다.
const changed = [];
for (const file of regJson.failedItems) {
  const box = await page.evaluate(async ([a, b]) => {
    const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    const w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
    const px = img => { const c = new OffscreenCanvas(w, h); const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
    const pa = px(ia), pb = px(ib);
    let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2]) > 24) {
        n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) return null;
    const pad = 8, r = v => Math.round(v * 10) / 10;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    return { bbox: { x: r(x0 / w * 100), y: r(y0 / h * 100), w: r((x1 - x0 + 1) / w * 100), h: r((y1 - y0 + 1) / h * 100) }, diffRate: r(n / (w * h) * 100) };
  }, [uri(join(out, 'before', file)), uri(join(out, 'after', file))]);
  changed.push({ id: id(file), ...(box ?? { bbox: null, diffRate: 0 }) });
}
await browser.close();

const result = { changed, new: regJson.newItems.map(id), deleted: regJson.deletedItems.map(id), passed: regJson.passedItems.map(id) };
writeFileSync(join(out, 'compare.json'), JSON.stringify(result, null, 2));
console.log(`바뀜 ${result.changed.length} · 새로 ${result.new.length} · 없어짐 ${result.deleted.length} · 같음 ${result.passed.length} → ${join(out, 'compare.json')}`);
