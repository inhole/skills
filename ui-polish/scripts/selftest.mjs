#!/usr/bin/env node
// Self-check for the scripts. Run from a project that has Playwright to include the capture check; otherwise it is skipped.
// Usage: node scripts/selftest.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ratio } from './contrast.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'ui-polish-'));

// contrast: known WCAG values
assert.equal(ratio('#000', '#fff').toFixed(2), '21.00');
assert.equal(ratio('#9e9e9e', '#ffffff').toFixed(2), '2.68');
assert.equal(ratio('#868686', '#fff').toFixed(2), '3.64');

// measure.js: one function expression other browser tools can evaluate as `(${source})()`
assert.equal(typeof new Function(`return (${readFileSync(join(HERE, 'measure.js'), 'utf8')})`)(), 'function', 'measure.js evaluates to a function');

// css-dupes: merged duplicate, override inside @media, comments and strings ignored, keyframes skipped
writeFileSync(join(tmp, 'a.css'), '.chev{color:gray}\n/* .chev{} */\n.x,.chev{border:1px solid;content:"}"}\n@media (max-width:600px){.a{color:blue}.a{color:green}}\n@keyframes k{from{opacity:0}from{opacity:1}}\n');
const dupes = JSON.parse(execFileSync('node', [join(HERE, 'css-dupes.mjs'), tmp, '--json'], { encoding: 'utf8' }));
assert.equal(dupes.length, 2);
assert.deepEqual(dupes[0].added, ['border', 'content']);
assert.equal(dupes[0].at.map(a => a.split(':').pop()).join(','), '1,3');
assert.deepEqual(dupes[1].overridden, ['color: blue → green']);

// capture + report on a page with known defects
writeFileSync(join(tmp, 'page.html'), `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width">
<body style="margin:0;font:16px sans-serif">
<p id="low" style="color:#9e9e9e">Low contrast text</p>
<button id="tiny" style="width:16px;height:16px;padding:0">x</button>
<div id="tabs" style="display:flex;overflow-x:auto;scrollbar-width:none;width:200px"><span style="flex:none;width:150px">Tab one long</span><span style="flex:none;width:150px">Tab two</span></div>
<div id="cut" style="width:80px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">A very long title that is cut</div>
<span class="sr" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Screen reader only text</span>
<button aria-disabled="true" style="background:#ccc">Soon</button>
<p class="m">one</p><p class="m">two</p><header style="position:fixed;top:0;right:0">bar</header>
<script>fetch('https://stub.example/x').then(r => r.text()).then(t => console.error('stub ' + t))
const ac = new AbortController(); fetch('https://stub.example/slow', { signal: ac.signal }).catch(() => {}); setTimeout(() => ac.abort(), 100)</script>
</body></html>`);
writeFileSync(join(tmp, 'hook.mjs'), "export default async page => { await page.route('https://stub.example/x', r => r.fulfill({ body: 'ok', headers: { 'access-control-allow-origin': '*' } })); await page.route('https://stub.example/slow', () => {}); };");
writeFileSync(join(tmp, 'setup-fail.mjs'), "export default page => page.locator('#only-after-login').waitFor({ timeout: 500 });");
writeFileSync(join(tmp, 'findings.json'), JSON.stringify({ title: 'selftest', findings: [{ id: 'F1', severity: 'high', verdict: 'confirmed', location: 'page.html:3', problem: 'low contrast', selector: '#low' }, { id: 'F2', severity: 'low', verdict: 'confirmed', location: '-', problem: 'all matches', selector: '.m' }, { id: 'X1', severity: 'low', verdict: 'false-positive', location: '-', problem: 'nothing' }] }));
const cap = spawnSync('node', [join(HERE, 'capture.mjs'), pathToFileURL(join(tmp, 'page.html')).href, '--out', tmp, '--viewports', '390x844', '--marks', join(tmp, 'findings.json'), '--wait', '0', '--before-goto', join(tmp, 'hook.mjs'), '--hide-fixed'], { encoding: 'utf8' });
if (cap.status === 3) console.log('capture: skipped (no Playwright/browser)');
else {
  assert.equal(cap.status, 0, cap.stderr);
  const v = JSON.parse(readFileSync(join(tmp, 'metrics.json'), 'utf8')).viewports[0];
  assert.ok(v.contrast.some(c => c.ratio === 2.68 && c.samples[0].selector.includes('#low')), 'contrast');
  assert.ok(v.targets.some(t => t.selector.includes('#tiny')), 'target size');
  const tabs = v.clipped.find(c => c.kind === 'scroll-x');
  assert.ok(tabs?.scrollbarHidden && tabs.cutChildren.length === 1, 'hidden scroller with cut item');
  assert.ok(v.clipped.some(c => c.kind === 'ellipsis' && c.selector.includes('#cut')), 'ellipsis');
  assert.ok(!v.clipped.some(c => c.selector.includes('.sr')), 'sr-only ignored');
  assert.equal(v.ariaDisabled.length, 1, 'aria-disabled listed');
  assert.ok(v.marks[0].box, 'mark resolved');
  assert.equal(v.marks[1].boxes.length, 2, 'every match marked');
  assert.ok(v.console.some(c => c.text === 'stub ok'), '--before-goto ran before the first load');
  assert.ok(v.aborted.some(a => a.url.endsWith('/slow')) && !v.network.some(n => n.url.endsWith('/slow')), 'ERR_ABORTED kept out of network');
  // --setup that times out: exit 1, one JSON line with the final URL and a screenshot
  const bad = spawnSync('node', [join(HERE, 'capture.mjs'), pathToFileURL(join(tmp, 'page.html')).href, '--out', join(tmp, 'bad'), '--viewports', '390x844', '--wait', '0', '--setup', join(tmp, 'setup-fail.mjs')], { encoding: 'utf8' });
  assert.equal(bad.status, 1, bad.stderr);
  const err = JSON.parse(bad.stdout.trim().split('\n').pop());
  assert.ok(err.error === 'setup failed' && err.finalUrl.endsWith('page.html') && existsSync(err.shot), bad.stdout);
  // UI_REVIEW_PLAYWRIGHT may name the package folder
  let pwDir = null;
  try { pwDir = dirname(createRequire(join(process.cwd(), 'noop.js')).resolve('playwright/package.json')); } catch {} // global-only installs skip this check
  if (pwDir) { const viaDir = spawnSync('node', [join(HERE, 'capture.mjs'), pathToFileURL(join(tmp, 'page.html')).href, '--out', join(tmp, 'dir'), '--viewports', '390x844', '--wait', '0'], { encoding: 'utf8', env: { ...process.env, UI_REVIEW_PLAYWRIGHT: pwDir } });
  assert.equal(viaDir.status, 0, viaDir.stdout + viaDir.stderr); }
  execFileSync('node', [join(HERE, 'report.mjs'), join(tmp, 'findings.json'), '--metrics', join(tmp, 'metrics.json')]);
  const html = readFileSync(join(tmp, 'report.html'), 'utf8');
  assert.equal(html.split('href="#f-F2"').length - 1, 2, 'two marks for F2');
  assert.ok(html.includes('href="#f-F1"') && html.includes('False positives (checked and dropped)'), 'report');
  console.log('capture + report: ok');
}
console.log('selftest ok');
