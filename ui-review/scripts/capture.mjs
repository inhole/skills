#!/usr/bin/env node
// Screen review: capture a running page at several widths and measure what code review cannot see.
// Usage: node capture.mjs <url> --out <dir> [--viewports 1440x900,390x844] [--setup setup.mjs]
//          [--storage-state state.json] [--marks findings.json] [--css "<extra css>"] [--wait 800]
//          [--before-goto hook.mjs] [--hide-fixed]
// Writes <dir>/w<width>.png (full page, deviceScaleFactor 1 so 1 image px = 1 CSS px) and <dir>/metrics.json.
// Exit 3 = Playwright or a browser is missing: the caller skips the screen step and says so.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i < 0 ? dflt : args[i + 1]; };
const url = args[0];
const out = opt('--out');
if (!url || url.startsWith('--') || !out) {
  console.error('usage: node capture.mjs <url> --out <dir> [--viewports 1440x900,390x844] [--setup f.mjs] [--storage-state f.json] [--marks findings.json] [--css "..."] [--wait ms] [--before-goto f.mjs] [--hide-fixed]');
  process.exit(2);
}

// Resolve a package from the project (cwd), then global node_modules. The skill folder ships no node_modules.
function resolvePkg(name) {
  const roots = [process.cwd()];
  try { roots.push(execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch {}
  for (const root of roots) {
    try { return createRequire(join(root, 'noop.js')).resolve(name); } catch {}
  }
  return null;
}

const skip = reason => { console.log(JSON.stringify({ skipped: true, reason })); process.exit(3); };
const pwPath = process.env.UI_REVIEW_PLAYWRIGHT ?? resolvePkg('playwright') ?? resolvePkg('playwright-core');
if (!pwPath) skip('playwright not found (project or global). Install: npm i -D playwright && npx playwright install chromium');
const pw = await import(pathToFileURL(pwPath).href);
const chromium = pw.chromium ?? pw.default?.chromium; // CJS index.js puts exports under default

async function launch() {
  const tries = [{}, { channel: 'chrome' }, { channel: 'msedge' }];
  let last;
  for (const t of tries) { try { return await chromium.launch({ headless: true, ...t }); } catch (e) { last = e; } }
  skip(`no browser: run \`npx playwright install chromium\` or install Google Chrome. Last error: ${String(last?.message ?? last).split('\n')[0]}`);
}

const viewports = opt('--viewports', '1440x900,390x844').split(',').map(v => { const [w, h] = v.split('x').map(Number); return { width: w, height: h }; });
const hook = name => opt(name) ? import(pathToFileURL(resolve(opt(name))).href).then(m => m.default) : null;
const setup = await hook('--setup');
const beforeGoto = await hook('--before-goto'); // runs before the first load, e.g. page.route() to stub responses
const hideFixed = args.includes('--hide-fixed');
const storageState = opt('--storage-state');
const marksSrc = opt('--marks') ? JSON.parse(readFileSync(opt('--marks'), 'utf8')) : null;
const marks = marksSrc ? (marksSrc.findings ?? marksSrc).filter(m => m.selector) : [];
const extraCss = opt('--css', '');
const waitMs = Number(opt('--wait', '800'));
const axePath = resolvePkg('axe-core/axe.min.js');
// networkidle never comes on pages with polling or streaming; wait for it briefly, then go on.
const settle = page => page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';

mkdirSync(out, { recursive: true });
const browser = await launch();
const result = { url, date: new Date().toISOString(), viewports: [] };

for (const vp of viewports) {
  const context = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, ...(storageState ? { storageState } : {}) });
  const page = await context.newPage();
  const consoleLog = [], network = [];
  // Keep only what the last loaded document logs, not the login or navigation before it.
  page.on('framenavigated', f => { if (f === page.mainFrame()) consoleLog.length = network.length = 0; });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') consoleLog.push({ type: m.type(), text: m.text().slice(0, 300) }); });
  page.on('pageerror', e => consoleLog.push({ type: 'pageerror', text: String(e).slice(0, 300) }));
  page.on('requestfailed', r => network.push({ url: r.url(), failure: r.failure()?.errorText }));
  page.on('response', r => { if (r.status() >= 400) network.push({ url: r.url(), status: r.status() }); });

  if (beforeGoto) await beforeGoto(page, { url, viewport: vp });
  await page.goto(url, { waitUntil: 'load' });
  await settle(page);
  if (setup) { await setup(page, { url, viewport: vp }); await settle(page); }
  await page.addStyleTag({ content: FREEZE + extraCss });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(waitMs);

  const m = await page.evaluate(measure, marks.map(({ id, selector }) => ({ id, selector })));
  if (axePath) {
    await page.addScriptTag({ path: axePath });
    m.axe = await page.evaluate(async () => {
      const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] });
      return r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 5).map(n => n.target.join(' ')) }));
    });
  } else m.axe = 'skipped: axe-core not installed (optional: npm i -D axe-core)';

  const shot = `w${vp.width}.png`;
  // Fixed/sticky bars repeat or land mid-page in a full-page shot; hide them only for the picture (measured above).
  if (hideFixed) await page.evaluate(() => { for (const el of document.querySelectorAll('body *')) if (/fixed|sticky/.test(getComputedStyle(el).position)) el.style.setProperty('visibility', 'hidden', 'important'); });
  await page.screenshot({ path: join(out, shot), fullPage: true });
  result.viewports.push({ ...vp, shot, finalUrl: page.url(), console: consoleLog, network, ...m });
  await context.close();
}
await browser.close();
writeFileSync(join(out, 'metrics.json'), JSON.stringify(result, null, 2));

for (const v of result.viewports) {
  console.log(`[${v.width}] ${v.shot} doc ${v.docWidth}x${v.docHeight} | contrast fails ${v.contrast.length} (unknown bg ${v.contrastUnknown.length}) | small targets ${v.targets.length} (<44: ${v.targetsAdvisory}) | page h-scroll ${v.overflow.page} offenders ${v.overflow.offenders.length} | clipped ${v.clipped.length} | aria-disabled ${v.ariaDisabled.length} | broken img ${v.brokenImages.length} | console ${v.console.length} | network ${v.network.length} | axe ${Array.isArray(v.axe) ? v.axe.length : 'skipped'} | marks ${v.marks.filter(x => x.box).length}/${v.marks.length}`);
}
console.log(`metrics: ${join(out, 'metrics.json')}`);

// Runs inside the page. Pure DOM, no imports.
function measure(markList) {
  const LIMIT = 40;
  const cx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  cx.canvas.width = cx.canvas.height = 1;
  const cache = new Map();
  // Normalise any CSS colour (rgb, oklch, color(), named) through the canvas.
  const rgba = c => {
    if (cache.has(c)) return cache.get(c);
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data;
    const v = [r, g, b, a / 255]; cache.set(c, v); return v;
  };
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map(i => top[i] * a + under[i] * (1 - a)).concat(1); };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const box = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };
  const sel = el => {
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && e !== document.body && parts.length < 3; e = e.parentElement) {
      if (e.id) { parts.unshift('#' + CSS.escape(e.id)); break; }
      parts.unshift(e.tagName.toLowerCase() + [...e.classList].slice(0, 2).map(c => '.' + CSS.escape(c)).join(''));
    }
    return parts.join(' > ');
  };
  const visible = el => {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0;
  };
  const text = el => (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60);

  // Effective background from DOM ancestors. null = image/gradient underneath (check on the screenshot).
  const background = el => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== 'none') return null;
      const c = rgba(s.backgroundColor);
      if (c[3] > 0) { layers.push(c); if (c[3] === 1) break; }
    }
    let base = [255, 255, 255, 1];
    for (const c of layers.reverse()) base = c[3] === 1 ? c : over(c, base);
    return base;
  };
  const opacity = el => { let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };

  // 1. Text contrast (WCAG 1.4.3). Disabled controls are exempt and skipped.
  const groups = new Map(), unknown = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.trim() ? 1 : 2 });
  const seen = new Set();
  for (let n; (n = walker.nextNode());) {
    const el = n.parentElement; if (!el || seen.has(el)) continue; seen.add(el);
    if (!visible(el) || el.closest(':disabled,[aria-disabled="true"],[hidden],script,style,noscript')) continue;
    const s = getComputedStyle(el); const size = parseFloat(s.fontSize); if (!size) continue;
    const bg = background(el);
    if (!bg) { if (unknown.length < 15) unknown.push({ selector: sel(el), text: text(el), box: box(el) }); continue; }
    const fg0 = rgba(s.color); const fg = over([...fg0.slice(0, 3), fg0[3] * opacity(el)], bg);
    const weight = Number(s.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const need = large ? 3 : 4.5; const r = ratio(fg, bg);
    if (r >= need) continue;
    const key = `${hex(fg)}|${hex(bg)}|${size}|${weight}`;
    const g = groups.get(key) ?? { fg: hex(fg), bg: hex(bg), fontSize: size, fontWeight: weight, ratio: Math.round(r * 100) / 100, need, count: 0, samples: [] };
    g.count++; if (g.samples.length < 3) g.samples.push({ selector: sel(el), text: text(el), box: box(el) });
    groups.set(key, g);
  }
  const contrast = [...groups.values()].sort((a, b) => a.ratio - b.ratio).slice(0, LIMIT);

  // 2. Target size (WCAG 2.5.8 AA = 24x24 unless spaced; 44x44 advisory on narrow screens). Inline links in text are exempt.
  const INTERACTIVE = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=checkbox],[role=radio],[role=switch],[role=menuitem],[tabindex]:not([tabindex="-1"])';
  const targets = []; let advisory = 0;
  for (const el of document.querySelectorAll(INTERACTIVE)) {
    if (!visible(el) || el.matches(':disabled')) continue;
    const s = getComputedStyle(el);
    if (el.tagName === 'A' && s.display === 'inline' && (el.parentElement?.innerText.trim().length ?? 0) > (el.innerText.trim().length + 2)) continue;
    const b = box(el);
    if (b.w < 24 || b.h < 24) { if (targets.length < LIMIT) targets.push({ selector: sel(el), text: text(el), box: b }); }
    else if (innerWidth <= 480 && (b.w < 44 || b.h < 44)) advisory++;
  }

  // 3. Horizontal overflow of the page and the outermost elements that cause it.
  const docW = document.documentElement.clientWidth;
  const clipsX = e => { for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== 'visible') return true; } return false; };
  const offenders = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (offenders.length >= 20) break;
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > docW + 1 && !clipsX(el) && !offenders.some(o => o.el.contains(el))) offenders.push({ el, selector: sel(el), right: Math.round(r.right), box: box(el) });
  }

  // 4. Clipped, truncated or hidden-scroll content.
  const clipped = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (clipped.length >= LIMIT) break;
    if (!visible(el)) continue;
    const s = getComputedStyle(el);
    if (el.clientWidth <= 1 || el.clientHeight <= 1) continue; // visually-hidden (sr-only) text is clipped on purpose
    const xOver = el.scrollWidth > el.clientWidth + 1, yOver = el.scrollHeight > el.clientHeight + 1;
    if (!xOver && !yOver) continue;
    const ox = s.overflowX, oy = s.overflowY;
    let kind = null;
    if (s.textOverflow === 'ellipsis' && xOver && ox !== 'visible') kind = 'ellipsis';
    else if (s.webkitLineClamp && s.webkitLineClamp !== 'none' && yOver) kind = 'line-clamp';
    else if (xOver && /auto|scroll/.test(ox)) kind = 'scroll-x';
    else if (xOver && /hidden|clip/.test(ox)) kind = 'clipped-x';
    else if (yOver && /hidden|clip/.test(oy) && el.innerText?.trim()) kind = 'clipped-y';
    else if (xOver && ox === 'visible' && s.whiteSpace.includes('nowrap') && el.innerText?.trim()) kind = 'text-overflows-box';
    if (!kind) continue;
    const item = { kind, selector: sel(el), text: text(el), box: box(el), scroll: [el.scrollWidth, el.clientWidth] };
    if (kind === 'scroll-x') {
      const cr = el.getBoundingClientRect();
      item.scrollbarHidden = s.scrollbarWidth === 'none' || el.offsetHeight - el.clientHeight === 0;
      item.cutChildren = [...el.children].filter(c => { const r = c.getBoundingClientRect(); return r.width > 0 && ((r.left < cr.left - 1 && r.right > cr.left + 1) || (r.right > cr.right + 1 && r.left < cr.right - 1)); }).map(text).slice(0, 4);
    }
    clipped.push(item);
  }

  // aria-disabled controls stay focusable and clickable; skipped by the contrast check, so list them for a state-clarity look.
  const ariaDisabled = [...document.querySelectorAll('button[aria-disabled="true"],a[aria-disabled="true"],[role=button][aria-disabled="true"]')].filter(visible).slice(0, 20).map(el => ({ selector: sel(el), text: text(el), box: box(el) }));
  const brokenImages = [...document.images].filter(i => i.complete && i.naturalWidth === 0 && visible(i)).map(i => ({ src: i.currentSrc || i.src, selector: sel(i), box: box(i) }));

  const marks = markList.map(({ id, selector }) => {
    let els = []; try { els = [...document.querySelectorAll(selector)].filter(visible).slice(0, 20); } catch {}
    return { id, selector, box: els[0] ? box(els[0]) : null, boxes: els.map(box) };
  });

  return {
    docWidth: document.documentElement.scrollWidth, docHeight: document.documentElement.scrollHeight,
    lang: document.documentElement.lang || null,
    contrast, contrastUnknown: unknown, targets, targetsAdvisory: advisory,
    overflow: { page: document.documentElement.scrollWidth > docW, offenders: offenders.map(({ el, ...o }) => o) },
    clipped, ariaDisabled, brokenImages, marks,
  };
}
