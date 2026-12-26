#!/usr/bin/env node
// Screen step: open a running page in ego-browser at several widths, measure what code review cannot see, take screenshots.
// Usage: node capture.mjs <url> --out <dir> [--viewports 1440x900,390x844] [--setup setup.mjs]
//          [--marks findings.json] [--css "<extra css>"] [--wait 800] [--settle-ms 0] [--before-goto hook.mjs] [--hide-fixed]
//          [--profile <ego profile id or name>] [--allow-redirect] [--tabs 40] [--reflow] [--viewport-only] [--fail <url part>[=500|empty|<status>|<json>]]...
// Pages see prefers-reduced-motion: reduce; --settle-ms waits longer for JS animations (charts) before measuring and shooting.
// Keyboard walk: on desktop widths (over 480) it presses Tab up to --tabs times (0 = off) and records focus order, missing focus indicators
// and bars covering the focused element (metrics.json `focus`). Layout shift while loading is always recorded (`cls`).
// --reflow adds 320x640 as a desktop width (WCAG 1.4.10 reflow), and on the first desktop width re-measures twice: with text alone at
// 200% (`textZoom`, WCAG 1.4.4: root font size doubled, so rem/em text grows; px text that does not grow is listed as `fixedPx`) and with
// WCAG 1.4.12 text spacing (`textSpacing`). Each lists the clipping and page overflow that appear only then.
// --fail (repeatable): on the first desktop width (else the first width) the page is loaded again with every GET/HEAD request whose URL
// contains <url part> (`*` wildcards allowed) answered by the browser itself: 500 by default, `empty` = 200 with [], a status, or a JSON
// body (200). Writes are never touched. `failure` in metrics.json: how many requests were caught, what the screen said (generic-error,
// internal-error, silent-failure, empty-silent) and whether its retry button sent the request again (retry-no-request). Shot fail-<n>-w<width>.png.
// Nothing caught (service worker, server-rendered or inline data) = that state was not checked: listed in `unchecked`, not passed.
// Every viewport also gets `names` (accessibility tree: unnamed and same-name controls), `chromeIssues` (Chrome's own Issues panel)
// and `unchecked` (checks that could not run: axe missing, --fail that caught nothing, a keyboard walk that never reached the page).
// Each line prints png (image px), doc (document CSS px), vp (layout width) and scale (devicePixelRatio) so a mismatch shows.
// --viewport-only shoots only the visible window, not the full page: use it when --setup opened a dialog (a scroll-locked page
// shot full-length draws the fixed header again one window lower).
// Writes <dir>/w<width>.png (full page unless --viewport-only, deviceScaleFactor 1 so 1 image px = 1 CSS px) and <dir>/metrics.json.
// App shell (body fixed, an inner box scrolls): the window is grown by what that box hides for the full shot; metrics.json `innerScroll`.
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
  console.error('usage: node capture.mjs <url> --out <dir> [--viewports 1440x900,390x844] [--setup f.mjs] [--marks findings.json] [--css "..."] [--wait ms] [--settle-ms ms] [--before-goto f.mjs] [--hide-fixed] [--profile id|name] [--allow-redirect] [--tabs n] [--reflow] [--viewport-only] [--fail <url part>[=500|empty|<status>|<json>]]...');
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
// --fail <url part>[=mode]: mode 500 (default), empty (200 []), another status, or a JSON body answered with 200.
const fail = args.flatMap((a, i) => (a === '--fail' ? [args[i + 1] ?? ''] : [])).map(spec => {
  const m = spec.match(/^(.+?)(?:=(\d{3}|empty|[[{].*))?$/s);
  if (!m || m[1].startsWith('--')) { console.error(`--fail takes <url part>[=500|empty|<status>|<json>], got "${spec}"`); process.exit(2); }
  const mode = m[2] ?? '500', status = /^\d{3}$/.test(mode) ? Number(mode) : 200;
  const body = mode === 'empty' ? '[]' : /^[[{]/.test(mode) ? mode : '{"error":"injected by ui-ux-polish capture --fail"}';
  let json; try { json = JSON.parse(body); } catch { console.error(`--fail ${m[1]}: the body is not JSON: ${mode}`); process.exit(2); }
  // An empty list ([] or {"items":[]}) is judged as an empty state; other JSON is only loaded and shot.
  const empty = Array.isArray(json) ? !json.length : Object.values(json).every(v => !(Array.isArray(v) && v.length) && (v === null || typeof v !== 'object' || Array.isArray(v)));
  return { pattern: m[1], mode, status, body, kind: status >= 400 ? 'error' : empty ? 'empty' : 'data' };
});
const marksSrc = opt('--marks') ? JSON.parse(readFileSync(opt('--marks'), 'utf8')) : null;

const cfg = {
  url,
  out: resolve(out),
  viewports: (opt('--viewports', '1440x900,390x844') + (args.includes('--reflow') ? ',320x640r' : '')).split(',')
    .map(v => { const [w, h] = v.split('x').map(Number.parseFloat); return /r$/.test(v) ? { width: w, height: h, mobile: false, reflow: true } : { width: w, height: h, mobile: w <= 480 }; })
    .filter((v, i, all) => all.findIndex(x => x.width === v.width) === i), // a width given twice is captured once
  tabs: Number(opt('--tabs', '40')),
  reflow: args.includes('--reflow'),
  viewportOnly: args.includes('--viewport-only'),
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
  fail,
};
cfg.failAt = Math.max(0, cfg.viewports.findIndex(v => !v.mobile && !v.reflow)); // --fail runs once: first desktop width, else the first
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
// A timed-out shot is taken again as in browser-capture-tips long-capture.md (shoot): tab forward, a near-invisible dot repainted every 30 ms (a still
// page gives no new frame), the first picture thrown away (it can be the top left enlarged, at the right size), one more kept.
const dot = on => page.evaluate(on => {
  document.getElementById('capture-tick')?.remove();
  if (!on) return;
  const d = document.createElement('div'); d.id = 'capture-tick'; d.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;pointer-events:none'; document.body.append(d);
  let n = 0; const t = setInterval(() => { if (d.isConnected) d.style.background = 'rgba(0,0,0,' + (n++ % 2 ? 0 : 0.004) + ')'; else clearInterval(t); }, 30);
}, on).catch(() => {});
const shoot = async cap => {
  try { return await cap(); } catch {}
  await page.cdp('Page.bringToFront').catch(() => {});
  await dot(true);
  try { await cap(); return await cap(); } finally { await dot(false); }
};
const snap = path => shoot(() => page.screenshot({ path })).then(() => path, () => null); // null = no picture
try {
  const setup = await hook(C.setup), beforeGoto = await hook(C.beforeGoto);
  // Console messages are hidden from CDP by default; local review pages need them.
  await page.cdp('egoAutomated.disable');
  for (const d of ['Runtime.enable', 'Network.enable', 'Page.enable']) await page.cdp(d);
  await page.cdp('Audits.enable').catch(() => {}); // Chrome's Issues panel (form, cookie and content issues) as Audits.issueAdded events
  await page.cdp('Emulation.setScrollbarsHidden', { hidden: true }).catch(() => {});
  // Chart libraries skip or shorten their entry animation under reduced motion; CSS freeze alone misses JS animations.
  await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  // Layout shifts from the first paint, for measure.js \`cls\` (inputs excluded, as CLS does).
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__uiuxShifts=[];try{new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.__uiuxShifts.push({t:e.startTime,v:e.value,nodes:(e.sources||[]).map(s=>s.node)})}).observe({type:"layout-shift",buffered:true})}catch{}' });
  for (const [vpIndex, vp] of C.viewports.entries()) {
    const unchecked = [];
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
    await page.goto('about:blank');
    await page.events(); // drop what came before this viewport
    if (beforeGoto) await beforeGoto(page, { url: C.url, viewport: vp });
    await page.goto(C.url, { waitUntil: 'load', timeout: 30000 });
    await settle();
    // Per-site browser zoom in the ego profile scales CSS px: override at width×z with scale 1/z so layout = vp.width and 1 image px = 1 CSS px.
    // Width rounded up, after dropping float error (0.800000011920929): rounded to nearest, 1024 at 80% is laid out at 1023.75 and misses min-width:1024px.
    const zoom = await page.evaluate(() => devicePixelRatio);
    const metrics = h => ({ width: Math.ceil((vp.width * zoom).toFixed(2)), height: Math.round(h * zoom), deviceScaleFactor: 1 / zoom, mobile: vp.mobile });
    // App shell (#147): the document does not scroll but a tall inner box (main with overflow-y:auto) does, so a document-size shot is one
    // window tall. Grow the window by what that box hides (16384 px at most) for the shot; the caller puts the height back.
    // stillHidden > 0 = the box has a fixed height and did not grow: the shot misses that much (scroll it with --setup and shoot again).
    const growInner = async () => {
      const found = await page.evaluate(() => {
        if (document.documentElement.scrollHeight > innerHeight + 1) return null;
        let best = null;
        for (const el of document.body.querySelectorAll('*')) {
          const hidden = el.scrollHeight - el.clientHeight;
          if (hidden > 1 && el.clientHeight >= innerHeight / 2 && /auto|scroll/.test(getComputedStyle(el).overflowY) && hidden > (best?.hidden ?? 0)) best = { el, hidden };
        }
        if (!best) return null;
        const e = best.el; e.dataset.uiuxInner = '';
        return { selector: e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].slice(0, 2).map(c => '.' + c).join(''), scrollHeight: e.scrollHeight, clientHeight: e.clientHeight, hidden: best.hidden };
      });
      if (!found) return null;
      found.windowHeight = Math.min(vp.height + found.hidden, 16384);
      await page.cdp('Emulation.setDeviceMetricsOverride', metrics(found.windowHeight));
      await page.waitForTimeout(300);
      found.stillHidden = await page.evaluate(() => { const e = document.querySelector('[data-uiux-inner]'); delete e.dataset.uiuxInner; return Math.max(0, e.scrollHeight - e.clientHeight); });
      if (found.stillHidden > 1) console.log('note: [' + vp.width + '] inner scroller ' + found.selector + ' still hides ' + found.stillHidden + 'px after growing the window: the full-page shot misses it');
      return found;
    };
    if (Math.abs(zoom - 1) > 0.01) {
      await page.cdp('Emulation.setDeviceMetricsOverride', metrics(vp.height));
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
    } else { m.axe = 'skipped: axe-core not installed (optional: npm i -D axe-core)'; unchecked.push({ check: 'axe', reason: 'axe-core not installed in the project' }); }

    // Accessible names from the browser's accessibility tree (no axe needed): mark the candidates, measure.js 'ax' describes them.
    try {
      const { nodes } = await page.cdp('Accessibility.getFullAXTree');
      const ROLES = /^(button|link|image|img|checkbox|radio|switch|tab|menuitem|menuitemcheckbox|menuitemradio|slider)$/;
      const live = nodes.filter(n => !n.ignored && ROLES.test(n.role?.value ?? '') && n.backendDOMNodeId);
      const key = n => n.role.value + ' ' + String(n.name?.value ?? '').trim(), count = new Map();
      for (const n of live) count.set(key(n), (count.get(key(n)) ?? 0) + 1);
      const pick = live.filter(n => !String(n.name?.value ?? '').trim() || (/^(button|link)$/.test(n.role.value) && count.get(key(n)) >= 2)).slice(0, 80);
      const info = [];
      if (pick.length) await page.cdp('DOM.getDocument', { depth: 0 });
      for (const n of pick) {
        const o = await page.cdp('DOM.resolveNode', { backendNodeId: n.backendDOMNodeId }).catch(() => null);
        if (!o?.object?.objectId) continue;
        info.push({ role: n.role.value === 'img' ? 'image' : n.role.value, name: String(n.name?.value ?? '').trim() });
        await page.cdp('Runtime.callFunctionOn', { objectId: o.object.objectId, functionDeclaration: 'function(i){ if (this.setAttribute) this.setAttribute("data-uiux-ax", i) }', arguments: [{ value: String(info.length - 1) }] }).catch(() => {});
      }
      m.names = await page.evaluate('(' + C.measure + ')([], "ax", ' + JSON.stringify(info) + ')');
    } catch (e) { m.names = []; unchecked.push({ check: 'names', reason: 'accessibility tree not available: ' + String(e?.message ?? e).split('\n')[0] }); }

    // Keep only what the last loaded document logged, not the login or navigation before it.
    let ev = await page.events();
    const main = (await page.cdp('Page.getFrameTree')).frameTree.frame.id;
    const nav = ev.findLastIndex(e => e.method === 'Network.requestWillBeSent' && e.params.type === 'Document' && e.params.frameId === main);
    if (nav > 0) ev = ev.slice(nav);
    const urls = new Map(ev.filter(e => e.method === 'Network.requestWillBeSent').map(e => [e.params.requestId, e.params.request.url]));
    const consoleLog = [], network = [], aborted = [], issues = new Map();
    let docStatus = 0;
    for (const e of ev) {
      const p = e.params;
      if (e.method === 'Network.responseReceived' && p.type === 'Document' && p.frameId === main) docStatus = p.response.status;
      if (e.method === 'Runtime.consoleAPICalled' && /^(error|warning|assert)$/.test(p.type)) consoleLog.push({ type: p.type === 'warning' ? 'warning' : 'error', text: p.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300) });
      if (e.method === 'Runtime.exceptionThrown') consoleLog.push({ type: 'pageerror', text: String(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).slice(0, 300) });
      // ERR_ABORTED / canceled is a request the page itself cancelled (React StrictMode double fetch, navigation): noise, kept apart.
      if (e.method === 'Network.loadingFailed') (p.canceled || p.errorText === 'net::ERR_ABORTED' ? aborted : network).push({ url: urls.get(p.requestId) ?? '?', failure: p.canceled ? 'net::ERR_ABORTED' : p.errorText });
      if (e.method === 'Network.responseReceived' && p.response.status >= 400) network.push({ url: p.response.url, status: p.response.status });
      if (e.method === 'Audits.issueAdded') {
        const d = Object.values(p.issue.details ?? {})[0] ?? {}, type = d.errorType ?? d.violationType ?? d.violatingNodeAttribute ?? d.reason ?? (d.cookieWarningReasons ?? d.cookieExclusionReasons ?? [])[0] ?? '';
        const k = p.issue.code + ' ' + type; issues.set(k, { code: p.issue.code, type, count: (issues.get(k)?.count ?? 0) + 1 });
      }
    }
    const chromeIssues = [...issues.values()].slice(0, 20);
    // The page itself answered 4xx/5xx (a static server on a port another job already holds serves its own folder): never a pass.
    if (docStatus >= 400) throw Object.assign(new Error('document status'), { report: { error: 'document status ' + docStatus, viewport: vp.width, url: C.url, finalUrl: await page.url(), message: 'the page answered ' + docStatus + ': check the server and the URL (another server on that port?)' } });

    const shot = 'w' + vp.width + '.png';
    // Fixed/sticky bars repeat or land mid-page in a full-page shot; hide them only for the picture (measured above).
    if (C.hideFixed) await page.evaluate(() => { for (const el of document.querySelectorAll('body *')) if (/fixed|sticky/.test(getComputedStyle(el).position)) { el.style.setProperty('visibility', 'hidden', 'important'); el.dataset.uiuxHidden = ''; } });
    // Raw CDP, not page.screenshot: fullPage under a device-metrics override times out in Ego Lite (2026-12-18), and with browser zoom
    // page.screenshot scales by the 1/zoom device scale (image px ≠ CSS px). CDP draws 1:1 at scale 1 but sizes the clip ×1/zoom, so pass doc × zoom.
    const innerScroll = C.viewportOnly ? null : await growInner();
    const doc = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
    const req = C.viewportOnly ? { format: 'png' } : { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.round(doc.w * zoom), height: Math.round(doc.h * zoom), scale: 1 } };
    const { data } = await shoot(() => page.cdp('Page.captureScreenshot', req));
    fs.writeFileSync(C.out + '/' + shot, Buffer.from(data, 'base64'));
    if (innerScroll) await page.cdp('Emulation.setDeviceMetricsOverride', metrics(vp.height));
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

    // --fail: load the page again with the named data requests answered by the browser (Fetch domain, those patterns only), once per spec.
    let failure;
    if (C.fail.length && vpIndex === C.failAt) {
      failure = [];
      for (const [n, f] of C.fail.entries()) {
        const rec = { pattern: f.pattern, mode: f.mode, intercepts: 0, urls: [], issues: [], retry: null, shot: null };
        let stop = false;
        const handle = e => {
          if (e.method !== 'Fetch.requestPaused') return null;
          const p = e.params, method = p.request.method;
          if (method !== 'GET' && method !== 'HEAD') return page.cdp('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {}); // never fake a write
          rec.intercepts++; if (rec.urls.length < 5) rec.urls.push(p.request.url);
          return page.cdp('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: f.status, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: Buffer.from(f.body).toString('base64') }).catch(() => {});
        };
        // A paused request waits until answered: keep answering while the page loads (ego hands CDP events over through page.events()).
        const pump = (async () => { while (!stop) { for (const e of await page.events().catch(() => [])) await handle(e); await new Promise(r => setTimeout(r, 30)); } })();
        // Not networkidle: after an answered request it can wait its full 10 s. Wait for the first caught request (3 s at most), then a moment.
        const caught = async () => { const t = Date.now(); while (!rec.intercepts && Date.now() - t < 3000) await page.waitForTimeout(100); await page.waitForTimeout(300); };
        try {
          await page.cdp('Fetch.enable', { patterns: [{ urlPattern: '*' + f.pattern + '*', requestStage: 'Request' }] });
          await page.goto('about:blank');
          await page.goto(C.url, { waitUntil: 'load', timeout: 30000 });
          await caught();
          if (setup) { await setup(page, { url: C.url, viewport: vp }); await caught(); }
          await page.evaluate(css => { const s = document.createElement('style'); s.textContent = css; document.head.append(s); }, C.css);
          await page.waitForTimeout(C.waitMs);
          const look = await page.evaluate('(' + C.measure + ')([], "failure", ' + JSON.stringify(f.kind) + ')');
          rec.shot = 'fail-' + (n + 1) + '-w' + vp.width + '.png';
          const grown = await growInner();
          const d2 = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
          const r2 = { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.round(d2.w * zoom), height: Math.round(d2.h * zoom), scale: 1 } };
          // A page that did not change after load gives no new frame and the shot waits ~10 s; bringing the tab forward draws one.
          await page.cdp('Page.bringToFront').catch(() => {});
          const { data: png } = await shoot(() => page.cdp('Page.captureScreenshot', r2));
          fs.writeFileSync(C.out + '/' + rec.shot, Buffer.from(png, 'base64'));
          if (grown) await page.cdp('Emulation.setDeviceMetricsOverride', metrics(vp.height));
          rec.issues = look.issues;
          if (look.retry) {
            const before = rec.intercepts;
            await page.evaluate(() => document.querySelector('[data-uiux-retry]')?.click());
            await page.waitForTimeout(1000);
            rec.retry = { ...look.retry, requestsAfter: rec.intercepts - before };
            if (!rec.retry.requestsAfter && before) rec.issues.push({ kind: 'retry-no-request', selector: look.retry.selector, text: look.retry.text });
          }
        } catch (e) { rec.error = String(e?.message ?? e).split('\n')[0]; }
        finally { stop = true; await pump; await page.cdp('Fetch.disable').catch(() => {}); }
        // Nothing caught: the failed state never appeared, so what the screen shows says nothing about it.
        if (!rec.intercepts) { rec.issues = []; rec.retry = null; unchecked.push({ check: 'fail', pattern: f.pattern, mode: f.mode, reason: rec.error ? 'load failed: ' + rec.error : 'no GET request matched (service worker, server-rendered or inline data?): this state was not checked' }); }
        // Caught, but --setup, the look or the shot failed (a setup waiting for rows that the failed state does not have): not a pass either.
        else if (rec.error) unchecked.push({ check: 'fail', pattern: f.pattern, mode: f.mode, reason: 'request caught, then the check failed (often --setup waiting for content the failed state lacks): ' + rec.error });
        failure.push(rec);
      }
    }
    result.viewports.push({ ...vp, shot, finalUrl, ...(moved ? { redirectedFrom: C.url } : {}), browserZoom: zoom, console: consoleLog, network, aborted, chromeIssues, ...m, ...(focusSteps ? { focusSteps } : {}), ...(textZoom ? { textZoom } : {}), ...(textSpacing ? { textSpacing } : {}), ...(failure ? { failure } : {}), ...(innerScroll ? { innerScroll } : {}), unchecked });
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
for (const v of result.viewports) if (v.focusSteps) {
  v.focus = focusFindings(v.focusSteps, { limit: cfg.tabs }); delete v.focusSteps;
  if (v.focus.reached === 'none') v.unchecked.push({ check: 'keyboard walk', reason: 'Tab never reached the page (focus stayed in browser UI): walk by hand' });
}
writeFileSync(join(cfg.out, 'metrics.json'), JSON.stringify(result, null, 2));
if (cfg.reflow && !result.viewports.some(v => v.textSpacing)) console.log('note: --reflow text 200% and text-spacing passes need a desktop width over 480 in --viewports (none given); not measured');

for (const v of result.viewports) {
  const png = readFileSync(join(cfg.out, v.shot)); // PNG header: width and height at bytes 16 and 20
  console.log(`[${v.width}] ${v.shot} png ${png.readUInt32BE(16)}x${png.readUInt32BE(20)} doc ${v.docWidth}x${v.docHeight} vp ${v.layoutWidth} scale ${v.scale} | contrast fails ${v.contrast.length} (unknown bg ${v.contrastUnknown.length}) | small targets ${v.targets.length} (<44: ${v.targetsAdvisory}) | page h-scroll ${v.overflow.page} offenders ${v.overflow.offenders.length} | clipped ${v.clipped.length} | aria-disabled ${v.ariaDisabled.length} | broken img ${v.brokenImages.length} | console ${v.console.length} | align ${(v.align ?? []).length} | row+button ${(v.rowActions ?? []).length} | network ${v.network.length} (aborted ${v.aborted.length}) | form ${(v.formFields ?? []).length} | mouse-only ${(v.pointerOnly ?? []).length} | cls ${v.cls?.score ?? '-'} | focus ${v.focus ? `${v.focus.items.length} (${v.focus.steps} tabs, ${v.focus.reached})` : '-'}${v.textZoom ? ` | text 200% clipped ${v.textZoom.clipped.length} (px text ${v.textZoom.fixedPx.count})` : ''}${v.textSpacing ? ` | text-spacing clipped ${v.textSpacing.clipped.length}` : ''} | names ${(v.names ?? []).length} | chrome issues ${(v.chromeIssues ?? []).length}${v.failure ? ' | fail ' + v.failure.map(f => `${f.pattern}=${f.mode}: caught ${f.intercepts}, ${f.error ? 'CHECK FAILED' : f.issues.map(i => i.kind).join('+') || 'no issue'}`).join('; ') : ''} | unchecked ${(v.unchecked ?? []).map(u => u.check).join(',') || 0} | axe ${Array.isArray(v.axe) ? v.axe.length : 'skipped'} | marks ${v.marks.filter(x => x.box).length}/${v.marks.length}`);
}
const off = x => Math.abs(x - 1) > 0.01;
// The width sent (metrics above) ÷ zoom, not innerWidth: that is a whole number, so 767 at 80% (really 767.5) still reads 767.
const over = v => Math.ceil((v.width * v.browserZoom).toFixed(2)) / v.browserZoom - v.width > 0.01;
for (const v of result.viewports.filter(v => off(v.browserZoom ?? 1) && !off(v.scale)))
  console.log(`note: [${v.width}] browser zoom ${Math.round(v.browserZoom * 100)}% in the ego profile was cancelled for this capture${over(v) ? `; laid out just over ${v.width}px, so max-width:${v.width}px rules do not apply (for those ask ${v.width - 1})` : ''}`);
for (const v of result.viewports.filter(v => Math.abs(v.layoutWidth - v.width) > 1 || off(v.scale))) // 1px: zoomed override widths are rounded up
  console.log(`note: [${v.width}] layout width ${v.layoutWidth}, scale ${v.scale}: ${off(v.scale) ? 'browser zoom could not be cancelled' : 'no <meta name="viewport"> (phone widths fall back to 980)'}; image px = CSS px × scale`);
for (const v of result.viewports.filter(v => v.redirectedFrom)) console.log(`note: [${v.width}] ${v.redirectedFrom} moved to ${v.finalUrl}; measured the page it landed on`);
for (const v of result.viewports) for (const u of (v.unchecked ?? []).filter(u => u.check === 'fail')) console.log(`note: [${v.width}] --fail ${u.pattern}=${u.mode}: ${u.reason}`);
console.log(`metrics: ${join(cfg.out, 'metrics.json')}`);
// Exit 4: zoom still on, so widths and screenshots are wrong; reset the site to 100% (⌘0) in that ego profile and run again.
if (result.viewports.some(v => off(v.scale))) { console.log('error: browser zoom is still on: open the site in that ego profile, press ⌘0 (100%), run again'); process.exit(4); }
