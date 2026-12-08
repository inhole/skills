#!/usr/bin/env node
// Screen review: capture a running page at several widths and measure what code review cannot see.
// Usage: node capture.mjs <url> --out <dir> [--viewports 1440x900,390x844] [--setup setup.mjs]
//          [--storage-state state.json] [--marks findings.json] [--css "<extra css>"] [--wait 800]
//          [--before-goto hook.mjs] [--hide-fixed]
// Writes <dir>/w<width>.png (full page, deviceScaleFactor 1 so 1 image px = 1 CSS px) and <dir>/metrics.json.
// Exit 3 = Playwright or a browser is missing: the caller skips the screen step and says so.
// Exit 1 with {"error":"setup failed",finalUrl,message,shot} = --setup threw; look at the shot (often a login page).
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
// UI_REVIEW_PLAYWRIGHT may be the package folder or a file in it; require.resolve turns a folder into its entry file.
let pwPath;
try { pwPath = process.env.UI_REVIEW_PLAYWRIGHT ? createRequire(import.meta.url).resolve(resolve(process.env.UI_REVIEW_PLAYWRIGHT)) : resolvePkg('playwright') ?? resolvePkg('playwright-core'); }
catch (e) { skip(`UI_REVIEW_PLAYWRIGHT does not resolve: ${String(e.message).split('\n')[0]}`); }
if (!pwPath) skip('playwright not found (project or global). Install in the project (npm i -D playwright), or outside it (npm i --prefix /tmp/pw playwright, then UI_REVIEW_PLAYWRIGHT=/tmp/pw/node_modules/playwright), or evaluate scripts/measure.js in another browser tool (references/screen-step.md)');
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
const MEASURE = readFileSync(new URL('./measure.js', import.meta.url), 'utf8'); // shared with other browser tools
const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';

mkdirSync(out, { recursive: true });
const browser = await launch();
const result = { url, date: new Date().toISOString(), viewports: [] };

for (const vp of viewports) {
  const context = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, ...(storageState ? { storageState } : {}) });
  const page = await context.newPage();
  const consoleLog = [], network = [], aborted = [];
  // Keep only what the last loaded document logs, not the login or navigation before it.
  page.on('framenavigated', f => { if (f === page.mainFrame()) consoleLog.length = network.length = aborted.length = 0; });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') consoleLog.push({ type: m.type(), text: m.text().slice(0, 300) }); });
  page.on('pageerror', e => consoleLog.push({ type: 'pageerror', text: String(e).slice(0, 300) }));
  // ERR_ABORTED is a request the page itself cancelled (React StrictMode double fetch, navigation): noise, kept apart.
  page.on('requestfailed', r => (r.failure()?.errorText === 'net::ERR_ABORTED' ? aborted : network).push({ url: r.url(), failure: r.failure()?.errorText }));
  page.on('response', r => { if (r.status() >= 400) network.push({ url: r.url(), status: r.status() }); });

  if (beforeGoto) await beforeGoto(page, { url, viewport: vp });
  await page.goto(url, { waitUntil: 'load' });
  await settle(page);
  if (setup) {
    // A setup that times out is usually a login redirect: report where the page ended up and what it showed, in one line.
    try { await setup(page, { url, viewport: vp }); }
    catch (e) {
      const shot = join(out, `setup-error-w${vp.width}.png`);
      await page.screenshot({ path: shot }).catch(() => {});
      console.log(JSON.stringify({ error: 'setup failed', viewport: vp.width, finalUrl: page.url(), message: String(e?.message ?? e).split('\n')[0], shot }));
      await browser.close();
      process.exit(1);
    }
    await settle(page);
  }
  await page.addStyleTag({ content: FREEZE + extraCss });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(waitMs);

  const m = await page.evaluate(`(${MEASURE})(${JSON.stringify(marks.map(({ id, selector }) => ({ id, selector })))})`);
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
  result.viewports.push({ ...vp, shot, finalUrl: page.url(), console: consoleLog, network, aborted, ...m });
  await context.close();
}
await browser.close();
writeFileSync(join(out, 'metrics.json'), JSON.stringify(result, null, 2));

for (const v of result.viewports) {
  console.log(`[${v.width}] ${v.shot} doc ${v.docWidth}x${v.docHeight} | contrast fails ${v.contrast.length} (unknown bg ${v.contrastUnknown.length}) | small targets ${v.targets.length} (<44: ${v.targetsAdvisory}) | page h-scroll ${v.overflow.page} offenders ${v.overflow.offenders.length} | clipped ${v.clipped.length} | aria-disabled ${v.ariaDisabled.length} | broken img ${v.brokenImages.length} | console ${v.console.length} | network ${v.network.length} (aborted ${v.aborted.length}) | axe ${Array.isArray(v.axe) ? v.axe.length : 'skipped'} | marks ${v.marks.filter(x => x.box).length}/${v.marks.length}`);
}
console.log(`metrics: ${join(out, 'metrics.json')}`);
