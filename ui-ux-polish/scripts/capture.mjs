#!/usr/bin/env node
// Screen step: open a running page in ego-browser at several widths, measure what code review cannot see, take screenshots.
// Usage: node capture.mjs <url> --out <dir> [--viewports 1440x900,390x844] [--setup setup.mjs]
//          [--marks findings.json] [--css "<extra css>"] [--wait 800] [--settle-ms 0] [--before-goto hook.mjs] [--hide-fixed]
//          [--profile <ego profile id or name>] [--allow-redirect] [--tabs 40] [--reflow]
// Pages see prefers-reduced-motion: reduce; --settle-ms waits longer for JS animations (charts) before measuring and shooting.
// Keyboard walk: on desktop widths (over 480) it presses Tab up to --tabs times (0 = off) and records focus order, missing focus indicators
// and bars covering the focused element (metrics.json `focus`). Layout shift while loading is always recorded (`cls`).
// --reflow adds 320x640 as a desktop width (WCAG 1.4.10 reflow), and on the first desktop width re-measures twice: with text alone at
// 200% (`textZoom`, WCAG 1.4.4: root font size doubled, so rem/em text grows; px text that does not grow is listed as `fixedPx`) and with
// WCAG 1.4.12 text spacing (`textSpacing`). Each lists the clipping and page overflow that appear only then.
// Each line prints png (image px), doc (document CSS px), vp (layout width) and scale (devicePixelRatio) so a mismatch shows.
// Writes <dir>/w<width>.png (full page, deviceScaleFactor 1 so 1 image px = 1 CSS px) and <dir>/metrics.json.
// Hooks (--setup, --before-goto) export default async (page, { url, viewport }) => {}; `page` is an ego-browser Page, not Playwright.
// Exit 3 = ego-browser missing or not reachable: the caller skips the screen step and says so.
// Per-site browser zoom in the ego profile is cancelled per capture (note line); exit 4 = it could not be, screenshots are not at the asked width.
// Exit 1 with {"error":"setup failed",finalUrl,message,shot} = --setup threw; look at the shot (often a login page).
// Without --setup a move to another path or #/ route on the same origin is followed and noted (finalUrl, redirectedFrom in metrics.json),
// unless it lands on a login page (login-like path or a password field).
// Exit 1 with {"error":"redirected",url,finalUrl,shot} = it landed on another origin or a login page;
// log in in that ego profile, pass --setup, or --allow-redirect when the move is expected.
// UI_UX_POLISH_EGO (older UI_POLISH_EGO) overrides the ego-browser command (default: ego-browser on PATH).
// --profile (or UI_UX_POLISH_EGO_PROFILE, older UI_POLISH_EGO_PROFILE) picks the Ego Lite profile, i.e. its logins; default is ego's default profile.
// Exit 1 with {"error":"profile not found",profiles} lists the ids and names to choose from.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { focusFindings } from './focus.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i < 0 ? dflt : args[i + 1]; };
const url = args[0];
const out = opt('--out');
if (!url || url.startsWith('--') || !out) {
  console.error('usage: node capture.mjs <url> --out <dir> [--viewports 1440x900,390x844] [--setup f.mjs] [--marks findings.json] [--css "..."] [--wait ms] [--settle-ms ms] [--before-goto f.mjs] [--hide-fixed] [--profile id|name] [--allow-redirect] [--tabs n] [--reflow]');
  process.exit(2);
}

const hookUrl = name => {
  if (!opt(name)) return null;
  const p = resolve(opt(name));
  if (!existsSync(p)) { console.error(`${name}: file not found: ${p}`); process.exit(2); }
  return pathToFileURL(p).href; // ego runs the script in its own process and folder: absolute URLs only
};
let axePath = null; // optional: axe-core from the project
try { axePath = createRequire(join(process.cwd(), 'noop.js')).resolve('axe-core/axe.min.js'); } catch {}
const marksSrc = opt('--marks') ? JSON.parse(readFileSync(opt('--marks'), 'utf8')) : null;

const cfg = {
  url,
  out: resolve(out),
  viewports: (opt('--viewports', '1440x900,390x844') + (args.includes('--reflow') ? ',320x640r' : '')).split(',')
    .map(v => { const [w, h] = v.split('x').map(Number.parseFloat); return /r$/.test(v) ? { width: w, height: h, mobile: false, reflow: true } : { width: w, height: h, mobile: w <= 480 }; })
    .filter((v, i, all) => all.findIndex(x => x.width === v.width) === i), // a width given twice is captured once
  tabs: Number(opt('--tabs', '40')),
  reflow: args.includes('--reflow'),
  setup: hookUrl('--setup'),
  beforeGoto: hookUrl('--before-goto'),
  hideFixed: args.includes('--hide-fixed'),
  allowRedirect: args.includes('--allow-redirect'),
  marks: marksSrc ? (marksSrc.findings ?? marksSrc).filter(m => m.selector).map(({ id, selector }) => ({ id, selector })) : [],
  css: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' + opt('--css', ''),
  waitMs: Number(opt('--wait', '800')) + Number(opt('--settle-ms', '0')),
  axePath,
  measure: readFileSync(new URL('./measure.js', import.meta.url), 'utf8'), // shared with any browser tool that can evaluate
  space: `ui-ux-polish capture ${Date.now()}`,
  profile: opt('--profile', process.env.UI_UX_POLISH_EGO_PROFILE || process.env.UI_POLISH_EGO_PROFILE || null),
};
if (!(cfg.waitMs >= 0)) { console.error('--wait and --settle-ms take a number of ms'); process.exit(2); }
if (!(cfg.tabs >= 0)) { console.error('--tabs takes a number of Tab presses (0 = no keyboard walk)'); process.exit(2); }
mkdirSync(cfg.out, { recursive: true });
rmSync(join(cfg.out, '.capture-result.json'), { force: true });

// Runs inside `ego-browser nodejs` (Node, ego globals taskSpace etc.). No env, no cwd: everything comes from C.
const EGO = String.raw`
const C = __CFG__;
const fs = await import('node:fs');
// The result goes to a file: ego prints console output on stderr and may cut long lines.
const done = r => fs.writeFileSync(C.out + '/.capture-result.json', JSON.stringify(r));
let profileId;
if (C.profile) {
  const list = await profiles();
  profileId = list.find(p => p.id === C.profile || p.name === C.profile)?.id;
  if (!profileId) { done({ error: 'profile not found', profile: C.profile, profiles: list.map(p => ({ id: p.id, name: p.name })) }); process.exit(0); }
}
const task = await taskSpace(C.space, profileId ? { profileId } : undefined);
const page = task.page('p1');
const result = { url: C.url, date: new Date().toISOString(), browser: 'ego-browser', viewports: [] };
const settle = () => page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
const hook = async u => u ? (await import(u)).default : null;
const snap = path => page.screenshot({ path }).catch(() => page.screenshot({ path })).then(() => path, () => null); // a timed-out shot draws on the next try; null = no picture
try {
  const setup = await hook(C.setup), beforeGoto = await hook(C.beforeGoto);
  // Console messages are hidden from CDP by default; local review pages need them.
  await page.cdp('egoAutomated.disable');
  for (const d of ['Runtime.enable', 'Network.enable', 'Page.enable']) await page.cdp(d);
  await page.cdp('Emulation.setScrollbarsHidden', { hidden: true }).catch(() => {});
  // Chart libraries skip or shorten their entry animation under reduced motion; CSS freeze alone misses JS animations.
  await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  // Layout shifts from the first paint, for measure.js \`cls\` (inputs excluded, as CLS does).
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__uiuxShifts=[];try{new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.__uiuxShifts.push({t:e.startTime,v:e.value,nodes:(e.sources||[]).map(s=>s.node)})}).observe({type:"layout-shift",buffered:true})}catch{}' });
  for (const vp of C.viewports) {
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
    await page.goto('about:blank');
    await page.events(); // drop what came before this viewport
    if (beforeGoto) await beforeGoto(page, { url: C.url, viewport: vp });
    await page.goto(C.url, { waitUntil: 'load', timeout: 30000 });
    await settle();
    // Per-site browser zoom in the ego profile scales CSS px: override at width×z with scale 1/z so layout = vp.width and 1 image px = 1 CSS px.
    const zoom = await page.evaluate(() => devicePixelRatio);
    if (Math.abs(zoom - 1) > 0.01) {
      await page.cdp('Emulation.setDeviceMetricsOverride', { width: Math.round(vp.width * zoom), height: Math.round(vp.height * zoom), deviceScaleFactor: 1 / zoom, mobile: vp.mobile });
      await page.goto(C.url, { waitUntil: 'load', timeout: 30000 });
      await settle();
    }
    const landed = await page.url(), a = new URL(landed), b = new URL(C.url), path = u => u.pathname.replace(/\/$/, '');
    const moved = a.origin !== b.origin || path(a) !== path(b) || (b.hash.startsWith('#/') && a.hash.split('?')[0] !== b.hash.split('?')[0]); // hash routes too
    // A same-origin move (an old URL sending 307 to its new one) is followed; a login page or another origin (SSO) is not.
    const login = moved && (/(^|[\/#_-])(log-?in|sign-?in|auth|sso)([\/?#_-]|$)/i.test(a.pathname + a.hash) || await page.evaluate(() => !!document.querySelector('input[type=password]')));
    if (!setup && !C.allowRedirect && moved && (a.origin !== b.origin || login)) {
      const shot = await snap(C.out + '/redirect-w' + vp.width + '.png');
      throw Object.assign(new Error('redirected'), { report: { error: 'redirected', viewport: vp.width, url: C.url, finalUrl: landed, message: 'the page moved to another URL (often a login page): log in in that ego profile, pass --setup, or --allow-redirect', shot } });
    }
    if (setup) {
      try { await setup(page, { url: C.url, viewport: vp }); }
      catch (e) {
        const shot = await snap(C.out + '/setup-error-w' + vp.width + '.png');
        throw Object.assign(new Error(String(e?.message ?? e).split('\n')[0]), { report: { error: 'setup failed', viewport: vp.width, finalUrl: await page.url(), message: String(e?.message ?? e).split('\n')[0], shot } });
      }
      await settle();
    }
    await page.evaluate(() => { window.__uiuxShiftsEnd = window.__uiuxShifts?.length; }); // our own CSS below may move things: not the page's shift
    await page.evaluate(css => { const s = document.createElement('style'); s.textContent = css; document.head.append(s); return document.fonts?.ready.then(() => 1); }, C.css);
    await page.waitForTimeout(C.waitMs);
    const m = await page.evaluate('(' + C.measure + ')(' + JSON.stringify(C.marks) + ')');
    Object.assign(m, await page.evaluate(() => ({ layoutWidth: innerWidth, scale: devicePixelRatio })));
    if (C.axePath) {
      await page.evaluate(fs.readFileSync(C.axePath, 'utf8'));
      m.axe = await page.evaluate(async () => {
        const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] });
        return r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 5).map(n => n.target.join(' ')) }));
      });
    } else m.axe = 'skipped: axe-core not installed (optional: npm i -D axe-core)';

    // Keep only what the last loaded document logged, not the login or navigation before it.
    let ev = await page.events();
    const main = (await page.cdp('Page.getFrameTree')).frameTree.frame.id;
    const nav = ev.findLastIndex(e => e.method === 'Network.requestWillBeSent' && e.params.type === 'Document' && e.params.frameId === main);
    if (nav > 0) ev = ev.slice(nav);
    const urls = new Map(ev.filter(e => e.method === 'Network.requestWillBeSent').map(e => [e.params.requestId, e.params.request.url]));
    const consoleLog = [], network = [], aborted = [];
    for (const e of ev) {
      const p = e.params;
      if (e.method === 'Runtime.consoleAPICalled' && /^(error|warning|assert)$/.test(p.type)) consoleLog.push({ type: p.type === 'warning' ? 'warning' : 'error', text: p.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300) });
      if (e.method === 'Runtime.exceptionThrown') consoleLog.push({ type: 'pageerror', text: String(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).slice(0, 300) });
      // ERR_ABORTED / canceled is a request the page itself cancelled (React StrictMode double fetch, navigation): noise, kept apart.
      if (e.method === 'Network.loadingFailed') (p.canceled || p.errorText === 'net::ERR_ABORTED' ? aborted : network).push({ url: urls.get(p.requestId) ?? '?', failure: p.canceled ? 'net::ERR_ABORTED' : p.errorText });
      if (e.method === 'Network.responseReceived' && p.response.status >= 400) network.push({ url: p.response.url, status: p.response.status });
    }

    const shot = 'w' + vp.width + '.png';
    // Fixed/sticky bars repeat or land mid-page in a full-page shot; hide them only for the picture (measured above).
    if (C.hideFixed) await page.evaluate(() => { for (const el of document.querySelectorAll('body *')) if (/fixed|sticky/.test(getComputedStyle(el).position)) { el.style.setProperty('visibility', 'hidden', 'important'); el.dataset.uiuxHidden = ''; } });
    // Raw CDP, not page.screenshot: fullPage under a device-metrics override times out in Ego Lite (2026-12-18), and with browser zoom
    // page.screenshot scales by the 1/zoom device scale (image px ≠ CSS px). CDP draws 1:1 at scale 1 but sizes the clip ×1/zoom, so pass doc × zoom.
    const doc = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
    const req = { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.round(doc.w * zoom), height: Math.round(doc.h * zoom), scale: 1 } };
    // About every other capture under emulation times out once (no frame in 15 s); the next try draws.
    const { data } = await page.cdp('Page.captureScreenshot', req).catch(() => page.cdp('Page.bringToFront').then(() => page.cdp('Page.captureScreenshot', req)));
    fs.writeFileSync(C.out + '/' + shot, Buffer.from(data, 'base64'));
    if (C.hideFixed) await page.evaluate(() => { for (const el of document.querySelectorAll('[data-uiux-hidden]')) { el.style.removeProperty('visibility'); delete el.dataset.uiuxHidden; } });
    // Keyboard walk on desktop widths, after the shot (focus can open menus): Tab from the top, one measure.js 'focus' look per press (focus.mjs turns it into findings).
    let focusSteps = null;
    if (C.tabs > 0 && !vp.mobile && !vp.reflow) {
      const M = mode => page.evaluate('(' + C.measure + ')([], ' + JSON.stringify(mode) + ')');
      await M('focus-base');
      focusSteps = [];
      for (let i = 0; i < C.tabs; i++) {
        for (const type of ['rawKeyDown', 'keyUp']) await page.cdp('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
        const s = await M('focus');
        // Tab moving inside an iframe keeps the iframe as activeElement: not a repeat, keep pressing (its inside is not judged).
        if (s?.again && s.frame && focusSteps.at(-1)?.index === s.index) continue;
        focusSteps.push(s);
        if (s === null || s.again) break;
      }
      await M('focus-end');
    }

    // WCAG 1.4.4 and 1.4.12 on the first desktop width (after the shot, so the picture is untouched; each pass removes its CSS again).
    let textZoom, textSpacing;
    if (C.reflow && !vp.mobile && !vp.reflow && !result.viewports.some(v => v.textSpacing)) {
      const key = c => c.kind + ' ' + c.selector, had = new Set(m.clipped.map(key));
      const pass = async (css, extra) => {
        await page.evaluate(css => { const s = document.createElement('style'); s.id = '__uiux-pass'; s.textContent = css; document.head.append(s); }, css);
        await page.waitForTimeout(150);
        const t = await page.evaluate('(' + C.measure + ')()'), more = extra ? await page.evaluate(extra) : {};
        await page.evaluate(() => document.getElementById('__uiux-pass')?.remove());
        return { clipped: t.clipped.filter(c => !had.has(key(c))), pageOverflow: t.overflow.page && !m.overflow.page, ...more };
      };
      // Text elements whose font size stays the same at 200% (set in px): the browser's text-size setting does not reach them.
      await page.evaluate(() => { window.__uiuxFont = new Map([...document.body.querySelectorAll('*')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) && e.getClientRects().length).map(e => [e, getComputedStyle(e).fontSize])); });
      textZoom = await pass(':root{font-size:200%!important}', () => {
        const fixed = [...window.__uiuxFont].filter(([e, f]) => e.isConnected && getComputedStyle(e).fontSize === f);
        delete window.__uiuxFont;
        return { fixedPx: { count: fixed.length, samples: fixed.slice(0, 5).map(([e, f]) => ({ text: (e.innerText || '').trim().slice(0, 40), fontSize: f })) } };
      });
      textSpacing = await pass('*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}');
    }
    const finalUrl = await page.url();
    result.viewports.push({ ...vp, shot, finalUrl, ...(moved ? { redirectedFrom: C.url } : {}), browserZoom: zoom, console: consoleLog, network, aborted, ...m, ...(focusSteps ? { focusSteps } : {}), ...(textZoom ? { textZoom } : {}), ...(textSpacing ? { textSpacing } : {}) });
  }
  await page.cdp('Emulation.clearDeviceMetricsOverride').catch(() => {});
  await task.finish({ keep: [] });
  done(result);
} catch (e) {
  done(e.report ?? { error: 'capture failed', message: String(e?.message ?? e).split('\n')[0] });
  await task.finish({ keep: [] }).catch(() => {});
}
`.replace('__CFG__', () => JSON.stringify(cfg));

const skip = reason => { console.log(JSON.stringify({ skipped: true, reason })); process.exit(3); };
const run = () => new Promise(done => {
  let child;
  try { child = spawn(process.env.UI_UX_POLISH_EGO || process.env.UI_POLISH_EGO || 'ego-browser', ['nodejs'], { stdio: ['pipe', 'pipe', 'pipe'] }); }
  catch (e) { return done({ spawnError: e }); }
  let stdout = '', stderr = '';
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });
  child.on('error', e => done({ spawnError: e }));
  child.on('close', code => done({ code, stdout, stderr }));
  child.stdin.end(EGO);
});

const r = await run();
if (r.spawnError) skip(`ego-browser not found (${r.spawnError.code ?? r.spawnError.message}). Install Ego Lite and its CLI, or set UI_UX_POLISH_EGO; see the ego-browser skill`);
const resultFile = join(cfg.out, '.capture-result.json');
// No result file: ego itself failed (not running, not connected, needs an update). The page was never measured.
if (!existsSync(resultFile)) skip(`ego-browser did not run the capture: ${(r.stderr + r.stdout).trim().split('\n').slice(-3).join(' | ').slice(0, 400)}`);
const result = JSON.parse(readFileSync(resultFile, 'utf8'));
rmSync(resultFile);
if (result.error) { console.log(JSON.stringify(result)); process.exit(1); }
for (const v of result.viewports) if (v.focusSteps) { v.focus = focusFindings(v.focusSteps, { limit: cfg.tabs }); delete v.focusSteps; }
writeFileSync(join(cfg.out, 'metrics.json'), JSON.stringify(result, null, 2));
if (cfg.reflow && !result.viewports.some(v => v.textSpacing)) console.log('note: --reflow text 200% and text-spacing passes need a desktop width over 480 in --viewports (none given); not measured');

for (const v of result.viewports) {
  const png = readFileSync(join(cfg.out, v.shot)); // PNG header: width and height at bytes 16 and 20
  console.log(`[${v.width}] ${v.shot} png ${png.readUInt32BE(16)}x${png.readUInt32BE(20)} doc ${v.docWidth}x${v.docHeight} vp ${v.layoutWidth} scale ${v.scale} | contrast fails ${v.contrast.length} (unknown bg ${v.contrastUnknown.length}) | small targets ${v.targets.length} (<44: ${v.targetsAdvisory}) | page h-scroll ${v.overflow.page} offenders ${v.overflow.offenders.length} | clipped ${v.clipped.length} | aria-disabled ${v.ariaDisabled.length} | broken img ${v.brokenImages.length} | console ${v.console.length} | align ${(v.align ?? []).length} | row+button ${(v.rowActions ?? []).length} | network ${v.network.length} (aborted ${v.aborted.length}) | form ${(v.formFields ?? []).length} | mouse-only ${(v.pointerOnly ?? []).length} | cls ${v.cls?.score ?? '-'} | focus ${v.focus ? `${v.focus.items.length} (${v.focus.steps} tabs, ${v.focus.reached})` : '-'}${v.textZoom ? ` | text 200% clipped ${v.textZoom.clipped.length} (px text ${v.textZoom.fixedPx.count})` : ''}${v.textSpacing ? ` | text-spacing clipped ${v.textSpacing.clipped.length}` : ''} | axe ${Array.isArray(v.axe) ? v.axe.length : 'skipped'} | marks ${v.marks.filter(x => x.box).length}/${v.marks.length}`);
}
const off = x => Math.abs(x - 1) > 0.01;
for (const v of result.viewports.filter(v => off(v.browserZoom ?? 1) && !off(v.scale)))
  console.log(`note: [${v.width}] browser zoom ${Math.round(v.browserZoom * 100)}% in the ego profile was cancelled for this capture`);
for (const v of result.viewports.filter(v => Math.abs(v.layoutWidth - v.width) > 1 || off(v.scale))) // 1px: zoomed override widths are rounded
  console.log(`note: [${v.width}] layout width ${v.layoutWidth}, scale ${v.scale}: ${off(v.scale) ? 'browser zoom could not be cancelled' : 'no <meta name="viewport"> (phone widths fall back to 980)'}; image px = CSS px × scale`);
for (const v of result.viewports.filter(v => v.redirectedFrom)) console.log(`note: [${v.width}] ${v.redirectedFrom} moved to ${v.finalUrl}; measured the page it landed on`);
console.log(`metrics: ${join(cfg.out, 'metrics.json')}`);
// Exit 4: zoom still on, so widths and screenshots are wrong; reset the site to 100% (⌘0) in that ego profile and run again.
if (result.viewports.some(v => off(v.scale))) { console.log('error: browser zoom is still on: open the site in that ego profile, press ⌘0 (100%), run again'); process.exit(4); }
