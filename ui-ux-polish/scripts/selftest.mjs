#!/usr/bin/env node
// Self-check for the scripts. Browser-free parts always run; `--ego` also captures a local test page in ego-browser
// (opens and closes a task space in the user's Ego Lite, so it is opt-in).
// Usage: node scripts/selftest.mjs [--ego]
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ratio } from './contrast.mjs';
import { diff } from './metrics-diff.mjs';
import { focusFindings } from './focus.mjs';
import { scoreFindings, scoreMetrics } from './eval-score.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'ui-ux-polish-'));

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

// metrics-diff: fixed and new problems per width; worse when a count goes up or something new appears
const vp = (o = {}) => ({ width: 390, contrast: [], contrastUnknown: [], targets: [], targetsAdvisory: 0, overflow: { page: false, offenders: [] }, clipped: [], ariaDisabled: [], brokenImages: [], console: [], network: [], axe: 'skipped', ...o });
const before = { viewports: [vp({ targets: [{ selector: '#a' }, { selector: '#b' }], overflow: { page: true, offenders: [{ selector: '.wide' }] } })] };
const better = { viewports: [vp({ targets: [{ selector: '#b' }] })] };
const d1 = diff(before, better);
assert.equal(d1.worse, false);
assert.deepEqual(d1.rows.find(r => r.check === 'targets').fixed, ['#a']);
assert.deepEqual(d1.rows.find(r => r.check === 'pageOverflow').fixed, ['page scrolls sideways']);
const d2 = diff(before, { viewports: [vp({ targets: [{ selector: '#a' }, { selector: '#b' }], console: [{ type: 'error', text: 'x' }], overflow: { page: true, offenders: [{ selector: '.wide' }] } })] });
assert.ok(d2.worse && d2.rows.find(r => r.check === 'console').added[0] === 'error: x', 'new console error is worse');
writeFileSync(join(tmp, 'b.json'), JSON.stringify(before)); writeFileSync(join(tmp, 'a.json'), JSON.stringify(better));
assert.equal(spawnSync('node', [join(HERE, 'metrics-diff.mjs'), join(tmp, 'b.json'), join(tmp, 'a.json')]).status, 0);
assert.equal(spawnSync('node', [join(HERE, 'metrics-diff.mjs'), join(tmp, 'a.json'), join(tmp, 'b.json')]).status, 1);
const same = spawnSync('node', [join(HERE, 'metrics-diff.mjs'), join(tmp, 'b.json'), join(tmp, 'b.json')], { encoding: 'utf8' });
assert.ok(same.status === 0 && same.stdout.startsWith('변화 없음'), 'identical metrics say "변화 없음" and exit 0');
// paths with spaces and a symlinked skill folder (how skills are installed) still print; unreadable input is exit 1 with a message
const spaced = join(tmp, 'sp ace'), linked = join(tmp, 'linked skill');
mkdirSync(spaced); symlinkSync(HERE, linked);
writeFileSync(join(spaced, 'b.json'), JSON.stringify(before));
const viaLink = spawnSync('node', [join(linked, 'metrics-diff.mjs'), join(spaced, 'b.json'), join(spaced, 'b.json')], { encoding: 'utf8' });
assert.ok(viaLink.status === 0 && viaLink.stdout.startsWith('변화 없음'), `metrics-diff via symlink + spaces: ${viaLink.stdout}${viaLink.stderr}`);
assert.match(spawnSync('node', [join(linked, 'contrast.mjs'), '#000', '#fff'], { encoding: 'utf8' }).stdout, /21\.00:1/);
// #126: hex without # works; rgb() or a name is exit 2 with a message, not NaN and exit 0
assert.match(spawnSync('node', [join(HERE, 'contrast.mjs'), '1f2328', 'ffffff'], { encoding: 'utf8' }).stdout, /1f2328 on ffffff: 15\.\d\d:1/);
const rgbIn = spawnSync('node', [join(HERE, 'contrast.mjs'), 'rgb(0,0,0)', '#fff'], { encoding: 'utf8' });
assert.ok(rgbIn.status === 2 && /not a hex colour: rgb/.test(rgbIn.stderr), rgbIn.stdout + rgbIn.stderr);
const missing = spawnSync('node', [join(HERE, 'metrics-diff.mjs'), join(spaced, 'nope.json'), join(spaced, 'b.json')], { encoding: 'utf8' });
assert.ok(missing.status === 1 && /cannot read .*sp ace\/nope\.json/.test(missing.stderr) && !missing.stderr.includes('    at '), missing.stderr);
writeFileSync(join(spaced, 'x.json'), '{}');
assert.equal(spawnSync('node', [join(HERE, 'metrics-diff.mjs'), join(spaced, 'x.json'), join(spaced, 'b.json')]).status, 1);

// capture without ego-browser: exit 3 and one JSON line, so the review goes on code-only
const noEgo = spawnSync('node', [join(HERE, 'capture.mjs'), 'http://127.0.0.1:9/', '--out', join(tmp, 'none')], { encoding: 'utf8', env: { ...process.env, UI_UX_POLISH_EGO: join(tmp, 'no-such-ego') } });
assert.equal(noEgo.status, 3, noEgo.stdout + noEgo.stderr);
const { UI_UX_POLISH_EGO: _, ...envOld } = process.env; // older name still read
assert.equal(spawnSync('node', [join(HERE, 'capture.mjs'), 'http://127.0.0.1:9/', '--out', join(tmp, 'none-old')], { env: { ...envOld, UI_POLISH_EGO: join(tmp, 'no-such-ego') } }).status, 3, 'UI_POLISH_EGO fallback');
assert.ok(JSON.parse(noEgo.stdout).skipped);
// browser zoom: cancelled zoom is a note and exit 0; zoom still on (scale ≠ 1) is exit 4. A fake ego writes the result file.
const fakeEgo = join(tmp, 'fake-ego');
writeFileSync(fakeEgo, `#!/usr/bin/env node
let s = ''; process.stdin.on('data', d => s += d).on('end', () => {
  const C = JSON.parse(s.match(/const C = (\\{.*?\\});\\n/s)[1]), fs = require('node:fs');
  const png = Buffer.alloc(24); png.writeUInt32BE(1440, 16); png.writeUInt32BE(900, 20); fs.writeFileSync(C.out + '/w1440.png', png);
  const v = ${JSON.stringify(vp({ width: 1440, height: 900, shot: 'w1440.png', layoutWidth: 1440, aborted: [], marks: [] }))};
  fs.writeFileSync(C.out + '/.capture-result.json', JSON.stringify({ viewports: [{ ...v, browserZoom: 0.9, scale: Number(process.env.FAKE_SCALE), ...JSON.parse(process.env.FAKE_VP ?? '{}') }] }));
});
`, { mode: 0o755 });
const zoomRun = (scale, fake = {}) => spawnSync('node', [join(HERE, 'capture.mjs'), 'http://127.0.0.1:9/', '--out', join(tmp, 'zoom' + scale), '--viewports', '1440x900'], { encoding: 'utf8', env: { ...process.env, UI_UX_POLISH_EGO: fakeEgo, FAKE_SCALE: String(scale), FAKE_VP: JSON.stringify(fake) } });
const zoomOk = zoomRun(1.00000002);
assert.ok(zoomOk.status === 0 && /browser zoom 90% .* cancelled/.test(zoomOk.stdout) && !/could not/.test(zoomOk.stdout), zoomOk.stdout + zoomOk.stderr);
// Laid out wider than asked = max-width rules at that width do not apply: said even when innerWidth reads as asked (767 at 80% is really 767.5).
for (const [width, layoutWidth, said] of [[767, 767, true], [1023, 1024, true], [766, 766, true], [1440, 1440, false], [390, 390, false]]) {
  const r = zoomRun(1, { width, layoutWidth, browserZoom: Math.fround(0.8) });
  assert.ok(r.status === 0 && r.stdout.includes(`max-width:${width}px rules do not apply`) === said, `note for ${width} at 80%: ${r.stdout}`);
}
// The width capture.mjs sends at each zoom: min-width rules at the asked width apply, max-width ones when asked 1px less (screen-step.md); 1440 and 390 stay exact.
const sent = new Function('vp', 'zoom', `return ${readFileSync(join(HERE, 'capture.mjs'), 'utf8').match(/const metrics = h => \(\{ width: (.*?), height:/)[1]}`);
for (const [zoom, want] of Object.entries({ 0.8: [312, 614, 615, 819, 820, 1152], 0.9: [351, 691, 692, 921, 922, 1296], 1.1: [429, 844, 845, 1126, 1127, 1584] })) {
  for (const z of [Number(zoom), Math.fround(zoom)]) { // devicePixelRatio comes as a 32-bit float
    assert.deepEqual([390, 767, 768, 1023, 1024, 1440].map(width => sent({ width }, z)), want, `widths at zoom ${z}`);
    for (const w of [767, 1023]) assert.ok(sent({ width: w - 1 }, z) / zoom <= w, `max-width ${w} at zoom ${z}`);
  }
}
const zoomOn = zoomRun(0.9);
assert.ok(zoomOn.status === 4 && /could not be cancelled/.test(zoomOn.stdout) && /⌘0/.test(zoomOn.stdout), zoomOn.stdout + zoomOn.stderr);

// report from a metrics file without a browser
writeFileSync(join(tmp, 'w390.png'), Buffer.from('89504e470d0a1a0a0000000d494844520000000100000001080600000000', 'hex'));
writeFileSync(join(tmp, 'findings.json'), JSON.stringify({ title: 'selftest', findings: [{ id: 'F1', severity: 'high', verdict: 'confirmed', location: 'page.html:3', problem: 'low contrast', selector: '#low' }, { id: 'F2', severity: 'low', verdict: 'confirmed', location: '-', problem: 'all matches', selector: '.m' }, { id: 'X1', severity: 'low', verdict: 'false-positive', location: '-', problem: 'nothing' }] }));
const fakeMetrics = { viewports: [vp({ shot: 'w390.png', marks: [{ id: 'F1', selector: '#low', box: { x: 0, y: 0, w: 1, h: 1 }, boxes: [{ x: 0, y: 0, w: 1, h: 1 }] }, { id: 'F2', selector: '.m', box: { x: 0, y: 0, w: 1, h: 1 }, boxes: [{ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 1 }] }] })] };
writeFileSync(join(tmp, 'metrics.json'), JSON.stringify(fakeMetrics));
execFileSync('node', [join(HERE, 'report.mjs'), join(tmp, 'findings.json'), '--metrics', join(tmp, 'metrics.json')]);
const html = readFileSync(join(tmp, 'report.html'), 'utf8');
assert.equal(html.split('href="#f-F2"').length - 1, 2, 'two marks for F2');
assert.ok(html.includes('href="#f-F1"') && html.includes('False positives (checked and dropped)'), 'report');
assert.ok(!html.includes('Screen verdict') && !html.includes('D-check') && html.includes('<td>—</td>'), 'no verdict/dchecks: old shape, Type shows —');
// verdict, finding type and D-check line (usability.md)
writeFileSync(join(tmp, 'findings-v.json'), JSON.stringify({ title: 'selftest', target: 'list', verdict: { see: 'OK', learn: 'Bad', overall: 'Bad', shots: ['w390.png'], note: 'clawback shows Paid' },
  dchecks: { D1: 'F1', D2: 'none', D3: 'none', D4: 'none', D5: 'F2' }, findings: [{ id: 'F1', severity: 'high', type: 'D1', verdict: 'confirmed', location: 'a', problem: 'amount cut' }, { id: 'F2', severity: 'high', type: 'D5', source: 'walk', verdict: 'confirmed', location: 'b', problem: 'Paid on clawback' }] }));
execFileSync('node', [join(HERE, 'report.mjs'), join(tmp, 'findings-v.json'), '--out', join(tmp, 'report-v.html')]);
const hv = readFileSync(join(tmp, 'report-v.html'), 'utf8');
assert.ok(hv.includes('<th>Easy to learn</th>') && hv.includes('<td><b>Bad</b></td>') && hv.includes('w390.png · clawback shows Paid'), 'verdict row');
assert.ok(hv.includes('<td>D5</td>') && hv.includes('D1 F1 · D2 none') && hv.includes('D6 not reported'), 'type column and D-check line');
assert.ok(!hv.includes('Task walk'), 'no walk: no walk section');
// multi-step registration walk: steps, minimum and back-tracks show in the report (usability.md §2)
writeFileSync(join(tmp, 'findings-w.json'), JSON.stringify({ title: 'selftest', walk: { task: 'operator registers a campaign', steps: 14, minimum: 8, backtracks: ['step 5: back to the list to copy the product code', 'step 9: input lost after the error'] }, findings: [] }));
execFileSync('node', [join(HERE, 'report.mjs'), join(tmp, 'findings-w.json'), '--out', join(tmp, 'report-w.html')]);
const hw = readFileSync(join(tmp, 'report-w.html'), 'utf8');
assert.ok(hw.includes('<b>steps 14</b> (minimum 8)') && hw.includes('<b>back-tracks 2</b>') && hw.includes('input lost after the error'), 'walk steps and back-tracks');
// alignment and row actions count in metrics-diff; older metrics without them still compare
const dAlign = diff({ viewports: [vp()] }, { viewports: [vp({ align: [{ kind: 'badge-text', selector: '.n' }], rowActions: [{ selector: 'tr.r' }] })] });
assert.ok(dAlign.worse && dAlign.rows.find(r => r.check === 'align').added[0] === 'badge-text .n' && dAlign.rows.find(r => r.check === 'rowActions').after === 1, 'align and rowActions diffed');
const dNew = diff({ viewports: [vp()] }, { viewports: [vp({ formFields: [{ kind: 'placeholder-only', selector: '#e' }], focus: { items: [{ kind: 'no-indicator', selector: '#b' }] }, cls: { score: 0.2, sources: [] } })] });
assert.ok(dNew.worse && dNew.rows.find(r => r.check === 'formFields').added[0] === 'placeholder-only #e' && dNew.rows.find(r => r.check === 'focus').after === 1 && dNew.rows.find(r => r.check === 'cls').after === 1, 'form, focus and cls diffed');

// focus.mjs: keyboard walk steps → findings (made-up steps, no browser)
const st = (index, o = {}) => ({ index, again: false, selector: '#s' + index, text: 'S' + index, box: { x: 0, y: index * 50, w: 100, h: 40 }, tabIndex: 0, indicator: true, covered: 0, ...o });
const fw = focusFindings([st(0), st(1, { indicator: false }), st(2, { covered: 0.7 }), st(3, { box: { x: 0, y: 10, w: 100, h: 20 } }), st(4, { box: { x: 500, y: 0, w: 100, h: 40 } }), null]);
assert.deepEqual(fw.items.map(i => i.kind + ' ' + i.selector), ['no-indicator #s1', 'obscured #s2', 'order #s3'], 'no ring, covered, jump back in the same column (a new column is not a jump): ' + JSON.stringify(fw.items));
assert.ok(fw.reached === 'end' && fw.steps === 5, 'walk ended when focus left the page');
// app shell: stored boxes look like a jump back (inner scroller moved), the previous element measured now (`prev`) is above: no jump
assert.equal(focusFindings([st(0, { box: { x: 0, y: 900, w: 100, h: 40 } }), st(1, { box: { x: 0, y: 300, w: 100, h: 40 }, prev: { x: 0, y: 240, w: 100, h: 40 } }), null]).items.length, 0, 'inner scroll is not an order jump');
const trap = focusFindings([st(0), st(1), st(2), st(1, { again: true })]);
assert.ok(trap.reached === 'trap' && trap.items[0].kind === 'trap' && trap.items[0].loop.join() === 'S1,S2', 'loop that never returns to the start is a trap');
assert.equal(focusFindings([st(0), st(1), st(0, { again: true })]).reached, 'wrapped');
assert.equal(focusFindings([null]).reached, 'none', 'first Tab left the page: nothing took focus');
assert.ok(focusFindings([st(0, { tabIndex: 3 })], { limit: 1 }).items[0].kind === 'positive-tabindex' && focusFindings([st(0)], { limit: 1 }).reached === 'limit');

// eval-score.mjs: machine layer needs `metric` items caught; anything on clean.html is a false positive; agent layer matches selectors
const ex = { fixtures: { 'a.html': { defects: [{ id: 'A1', selector: '#x', metric: 'formFields', kind: 'placeholder-only' }, { id: 'A2', selector: '#y', metric: 'targets' }, { id: 'A3', selector: '#z' }] }, 'clean.html': { defects: [] } } };
const sm = scoreMetrics(ex, { 'a.html': { viewports: [vp({ formFields: [{ kind: 'no-label', selector: 'form > #x' }], targets: [{ selector: 'p > #y' }] })] }, 'clean.html': { viewports: [vp({ pointerOnly: [{ selector: '#c' }] })] } });
assert.ok(sm.total === 2 && sm.caught === 1 && !sm.rows.find(r => r.id === 'A1').caught && sm.falsePositives[0].metric === 'pointerOnly', 'kind must match; clean items are false positives: ' + JSON.stringify(sm));
const sf = scoreFindings(ex, { 'a.html': { findings: [{ id: 'F1', selector: '#z', verdict: 'confirmed' }, { id: 'F2', location: 'a.html:3 #x', verdict: 'partial' }, { id: 'F3', selector: '#y', verdict: 'false-positive' }, { id: 'F4', selector: '#q', verdict: 'confirmed' }] }, 'clean.html': { findings: [{ id: 'C1', verdict: 'false-positive' }] } });
assert.ok(sf.caught === 2 && sf.total === 3 && sf.falsePositives.length === 0 && sf.unplanned.length === 1, 'agent layer: ' + JSON.stringify(sf));
// one finding catches one item; `#pw` does not match `#pw2`; a missing result file is reported, not passed
const ex2 = { fixtures: { 'f.html': { defects: [{ id: 'P1', selector: '#pw' }, { id: 'P2', selector: '#pw2' }, { id: 'A', selector: '#a' }, { id: 'B', selector: '#b' }] }, 'clean.html': { defects: [] } } };
const s2 = scoreFindings(ex2, { 'f.html': { findings: [{ id: 'F1', selector: '#pw2' }, { id: 'F2', location: 'f.html:3 #a, #b' }] } });
assert.ok(s2.caught === 2 && s2.rows.find(r => r.id === 'P1').caught === false && s2.rows.find(r => r.id === 'P2').by === 'F1', 'boundary match: ' + JSON.stringify(s2.rows));
assert.deepEqual(s2.missing, ['clean.html'], 'clean.html without findings is missing, not a pass');
assert.equal(scoreMetrics(ex2, {}).missing.length, 2);
// #89 FS8: a finding on the same selector about something else (method="get") does not catch "submit wipes the form" (mustMention)
const real = JSON.parse(readFileSync(join(HERE, '..', 'evals', 'expected.json'), 'utf8'));
const only = fx => ({ fixtures: { [fx]: real.fixtures[fx] } });
const fs8 = scoreFindings(only('form-signup.html'), { 'form-signup.html': { findings: [{ id: 'F1', selector: '#signup', problem: 'method="get" puts the password in the URL', rule: 'security', verdict: 'confirmed' }] } });
assert.equal(fs8.rows.find(r => r.id === 'FS8').caught, false, 'FS8 needs its own words, not only #signup: ' + JSON.stringify(fs8.rows));
const fs8b = scoreFindings(only('form-signup.html'), { 'form-signup.html': { findings: [{ id: 'F1', selector: '#signup', problem: '제출하면 페이지가 다시 열려 입력이 모두 사라짐', verdict: 'confirmed' }] } });
assert.equal(fs8b.rows.find(r => r.id === 'FS8').by, 'F1', 'FS8 caught when the finding says it');
// PR #119 review M2: the fix is advice, not what was seen ("keep the fields" in a method=get fix is not FS8); Latin words match whole
// words only ("tab" is not in "table", so a row-click finding is not LT5, the keyboard item)
const fs8c = scoreFindings(only('form-signup.html'), { 'form-signup.html': { findings: [{ id: 'F1', selector: '#signup', problem: 'method=get: password in URL', fix: 'use method=post and keep the fields', verdict: 'confirmed' }] } });
assert.equal(fs8c.rows.find(r => r.id === 'FS8').caught, false, 'fix is not read for mustMention: ' + JSON.stringify(fs8c.rows));
const lt5 = scoreFindings(only('list-thumbs.html'), { 'list-thumbs.html': { findings: [
  { id: 'F1', selector: 'tr.item', problem: 'The table row click and the 보기 button open the same detail', verdict: 'confirmed' },
  { id: 'F2', selector: '.view', problem: '보기 duplicates the row click', verdict: 'confirmed' }] } });
assert.ok(!lt5.rows.find(r => r.id === 'LT5').caught, '"table" is not "tab": ' + JSON.stringify(lt5.rows));
assert.ok(scoreFindings(only('list-thumbs.html'), { 'list-thumbs.html': { findings: [{ id: 'F1', selector: 'tr.item', problem: 'rows open only on click: Tab never reaches them', verdict: 'confirmed' }] } }).rows.find(r => r.id === 'LT5').caught, 'LT5 caught by "Tab"');
// PR #119 re-review R1: real wordings that must still count (endings and units after a Latin word: 320px, focusable, tabbing, handlers,
// aria-labels; Korean 끊김). One finding each, about that item only.
for (const [fx, id, f] of [
  ['list-thumbs.html', 'LT6', { selector: '.view', problem: '320px 폭에서 보기 버튼 글자가 한 글자씩 끊김' }],
  ['table-amounts.html', 'TA6', { selector: '.badge', problem: '320px에서 지급 배지가 한 글자씩 끊겨 보임' }],
  ['list-thumbs.html', 'LT6', { selector: '.view', problem: 'At 320px the 보기 button stacks one letter per line', rule: 'WCAG 1.4.10' }],
  ['list-thumbs.html', 'LT6', { selector: '.view', problem: 'At 320px wide the button text is broken into single characters' }],
  ['list-thumbs.html', 'LT5', { selector: 'tr.item', problem: 'Rows are not focusable; they open only on mouse click' }],
  ['list-thumbs.html', 'LT5', { selector: 'tr.item', problem: 'Rows cannot be reached by tabbing; onclick only' }],
  ['wizard.html', 'WZ6', { selector: '#btn-process', problem: '처리 has no click handlers attached' }],
  ['list-thumbs.html', 'LT8', { selector: '.view', problem: '보기 buttons have identical names; aria-labels needed' }],
  ...['본문을 가린다', '글을 가립니다', 'text is obscured by the button', 'overlapping the text', 'text hidden behind it'].map(problem => ['article.html', 'AR1', { selector: '#consult', problem }]),
  ['board.html', 'BD1', { selector: '#title', problem: '제목 글자가 20px로 원본 40px의 절반이고 색도 다름' }],
  ['board.html', 'BD2', { selector: '#board', problem: 'Board is 720px wide, 960px in the design' }],
  ['board.html', 'BD3', { selector: '#rows', problem: '목록 배경이 상자 테두리를 덮어 양옆·아래 선이 안 보임' }],
  ['form-signup.html', 'FS8', { selector: '#signup', problem: 'Submit refreshes the page; entered data disappears' }],
]) {
  const r = scoreFindings(only(fx), { [fx]: { findings: [{ id: 'F1', verdict: 'confirmed', ...f }] } });
  assert.equal(r.rows.find(x => x.id === id).by, 'F1', `${id} not caught by "${f.problem}": ` + JSON.stringify(r.rows));
}
// #89 LT3: the #fav finding also names tr.item; greedy order gave it to LT2 and left LT3 empty. A maximum matching keeps both.
const lt = scoreFindings(only('list-thumbs.html'), { 'list-thumbs.html': { findings: [
  { id: 'F1', selector: '#fav', location: 'tr.item > td > #fav', problem: '18px heart button is too small', verdict: 'confirmed' },
  { id: 'F2', selector: '.view', problem: '보기 opens the same detail as the row click (D2)', verdict: 'confirmed' }] } });
assert.ok(lt.rows.find(r => r.id === 'LT2').by === 'F2' && lt.rows.find(r => r.id === 'LT3').by === 'F1', 'max matching: ' + JSON.stringify(lt.rows));
// One finding per planted item, worded as the item asks: every agent item is caught, in either order (score = real count).
const synth = Object.fromEntries(Object.entries(real.fixtures).map(([fx, { defects }]) => [fx, { findings: defects.filter(d => d.agent !== false).map(d => ({ id: d.id, selector: d.selector || undefined, location: (d.agentMatch ?? [d.selector])[0], problem: (d.mustMention?.[0] ?? '') + ' ' + d.note, verdict: 'confirmed' })) }]));
const agentTotal = Object.values(real.fixtures).flatMap(f => f.defects).filter(d => d.agent !== false).length;
const all1 = scoreFindings(real, synth), all2 = scoreFindings(real, Object.fromEntries(Object.entries(synth).map(([k, v]) => [k, { findings: [...v.findings].reverse() }])));
assert.ok(all1.caught === agentTotal && all2.caught === agentTotal && all1.total === agentTotal && !all1.missing.length, `synthetic findings: ${all1.caught}/${all1.total}, reversed ${all2.caught}`);
// machine-only items (agent: false) are not in the agent layer; a fixture with only those needs no findings file
assert.ok(!all1.rows.some(r => r.id === 'IN1') && !all1.missing.includes('inline-data.html'), 'agent:false skipped');
// new lists: failure issues and names are scored; unchecked is scored for its item but never a false positive on clean.html
const ex3 = { fixtures: { 'd.html': { defects: [{ id: 'D1', selector: '#e', metric: 'failure', kind: 'generic-error' }, { id: 'D2', selector: '', metric: 'unchecked', kind: 'fail' }, { id: 'D3', selector: '#f', metric: 'names', kind: 'unnamed' }] }, 'clean.html': { defects: [] } } };
const s3 = scoreMetrics(ex3, { 'd.html': { viewports: [vp({ failure: [{ issues: [{ kind: 'generic-error', selector: 'main > #e' }] }], unchecked: [{ check: 'fail' }], names: [{ kind: 'unnamed', selector: '#f' }] })] }, 'clean.html': { viewports: [vp({ unchecked: [{ check: 'axe' }] })] } });
assert.ok(s3.caught === 3 && !s3.falsePositives.length, 'failure, unchecked and names lists: ' + JSON.stringify(s3));
// --fail takes <url part>[=mode]
assert.equal(spawnSync('node', [join(HERE, 'capture.mjs'), 'http://127.0.0.1:9/', '--out', join(tmp, 'f'), '--fail', '--reflow']).status, 2, '--fail without a url part is a usage error');
assert.equal(spawnSync('node', [join(HERE, 'capture.mjs'), 'http://127.0.0.1:9/', '--out', join(tmp, 'f'), '--fail', 'api={bad']).status, 2, '--fail with a body that is not JSON is a usage error');
const noDir = spawnSync('node', [join(HERE, 'eval-score.mjs'), '--findings', join(tmp, 'no-such-dir')], { encoding: 'utf8' });
assert.ok(noDir.status === 1 && /NO RESULT FILE/.test(noDir.stdout), 'wrong --findings path fails: ' + noDir.stdout);

// #174, #175, #187, #188: judgement rules no script can measure, so the text itself is checked (evals/README.md "Improve layer" tries them)
const improve = readFileSync(join(HERE, '..', 'references', 'improve.md'), 'utf8');
for (const [rule, re] of [
  ['#174 one option more noticeable', /call-to-action button: at least one makes it \*\*more\*\* noticeable than now/],
  ['#174 blurred shots at three places', /blurred shots at the first screen, mid-read and the page end/],
  ['#174 noticeable is not covering', /never from covering:.*does not hide the text or controls/],
  ['#175 search the design by screen text', /search it by the exact text shown on the screen, not only by component name/],
  ['#175 say what was searched', /write what you searched for \(texts, names, pages\) instead of/],
  ['#187 compare with the original frame', /compare with that original frame, not with a mockup we redrew from it/],
  ['#187 numbers side by side', /measure font size, colour and width in both and write the numbers side by side/],
  ['#187 no "as designed" claim on a difference or without the original', /Any difference is reported.*never as "matches the design".*cannot be opened.*what you compared with.*do not claim a match/],
  ['#188 zoom into the outer box', /zoom in on the outer box: all four border edges, all four corners and the background/],
]) assert.ok(re.test(improve), 'improve.md lost the rule: ' + rule);
assert.ok(/original design.*improve\.md\) §2/.test(readFileSync(join(HERE, '..', 'SKILL.md'), 'utf8')), 'SKILL.md lost the pointer to the original design rule (#187, #188)');

// #195 a timed-out shot in capture.mjs: the first picture after it is thrown away, on every shot the script takes.
{
  const src = readFileSync(join(HERE, 'capture.mjs'), 'utf8'), code = src.match(/const dot = [\s\S]*?\nconst shoot = [\s\S]*?\n\};\n/)?.[0] ?? '', log = [];
  const calls = src.split('\n').filter(l => /page\.(screenshot\(|cdp\('Page\.captureScreenshot')/.test(l));
  assert.ok(calls.length === 3 && calls.every(l => /shoot\(\(\) => page\./.test(l) && !/\.catch\(\(\) => page/.test(l)), 'every shot goes through shoot: ' + calls.join('\n'));
  const page = { evaluate: async (_, on) => { log.push(on ? 'dot' : 'no dot'); }, cdp: async () => {} };
  const run = answers => new Function('page', 'cap', `${code}; return shoot(cap);`)(page, async () => { const a = answers.shift(); if (a === 'timeout') throw new Error(a); return a; }).catch(e => e.message);
  assert.deepEqual([await run(['good']), log.join()], ['good', ''], 'no timeout: one shot, no dot');
  assert.deepEqual([await run(['timeout', 'enlarged', 'good']), log.join()], ['good', 'dot,no dot'], 'the enlarged first picture is not kept');
  assert.deepEqual([await run(['timeout', 'timeout']), log.join()], ['timeout', 'dot,no dot,dot,no dot'], 'a second timeout is an error, the dot removed');
}

// --ego: capture a local page with known defects in ego-browser
if (process.argv.includes('--ego')) {
  const page = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width">
<body style="margin:0;font:16px sans-serif">
<p id="low" style="color:#9e9e9e">Low contrast text</p>
<button id="tiny" style="width:16px;height:16px;padding:0">x</button>
<button id="cb" type="button" role="checkbox" aria-checked="false" aria-label="Select row" value="on" style="width:16px;height:16px;padding:0"></button>
<span id="lb">Row two</span><button id="cb2" type="button" role="checkbox" aria-labelledby="lb" aria-label="ignored" value="on" style="width:16px;height:16px;padding:0"></button>
<div id="tabs" style="display:flex;overflow-x:auto;scrollbar-width:none;width:200px"><span style="flex:none;width:150px">Tab one long</span><span style="flex:none;width:150px">Tab two</span></div>
<div id="cut" style="width:80px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">A very long title that is cut</div>
<span class="sr" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Screen reader only text</span>
<button aria-disabled="true" style="background:#ccc">Soon</button>
<p class="m">one</p><p class="m">two</p><header style="position:fixed;top:0;right:0">bar</header>
<a class="skip" href="#cap-bad" style="position:absolute;left:-1px;top:-1px;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Skip to content</a>
<div id="cap-cb" style="padding-left:12px">3 users</div><table style="border-collapse:collapse"><thead><tr><th style="padding:4px 12px;text-align:left"><input type="checkbox" aria-label="Select all" style="margin:0"></th><th style="padding:4px 12px;text-align:left">Name</th></tr></thead></table>
<div id="cap-bad">4 campaigns</div><table style="border-collapse:collapse"><thead><tr><th style="padding:4px 12px;text-align:left">Name</th></tr></thead><tbody><tr class="rowlink" style="cursor:pointer" onclick="0"><td style="padding:4px 12px">Spring <button class="view" style="min-width:44px;min-height:44px">View answer</button></td></tr></tbody></table>
<div style="padding:0 12px"><div id="cap-ok">2 campaigns</div><table style="border-collapse:collapse;margin-left:-12px"><thead><tr><th style="padding:4px 12px;text-align:left">Name</th></tr></thead></table></div>
<div style="display:flex;align-items:flex-start;gap:8px"><span id="badge-bad" style="display:inline-block;width:28px;height:28px;border-radius:50%;background:#333;color:#fff;text-align:center;line-height:28px">1</span><h3 style="margin:0;font-size:16px;line-height:16px">Basic info</h3></div>
<div style="display:flex;align-items:center;gap:8px"><span id="badge-ok" style="display:inline-block;width:28px;height:28px;border-radius:50%;background:#333;color:#fff;text-align:center;line-height:28px">2</span><h3 style="margin:0;font-size:16px;line-height:16px">Schedule</h3></div>
<div style="display:flex;align-items:center;gap:8px"><span id="badge-two" style="display:inline-block;width:36px;height:36px;border-radius:50%;background:#333"></span><div><div style="font-weight:700;line-height:20px">Sync</div><div style="color:#555;line-height:20px">Every hour</div></div></div>
<ul style="list-style:none;padding:0"><li style="display:flex;align-items:center;gap:8px"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" style="width:40px;height:40px;background:#ccc"><div><div>Kim</div><div>kim@example.test</div></div></li></ul>
<ul class="pg" style="display:flex;list-style:none;padding:0"><li style="cursor:pointer"><a href="#p1" style="display:block;padding:12px">1</a></li><li style="cursor:pointer"><a href="#p2" style="display:block;padding:12px">2</a></li></ul>
<form><div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;width:360px"><input aria-label="Title"><input aria-label="Code"></div>
<div id="choices" style="display:flex;gap:16px;padding-left:8px"><label><input type="radio" name="kind"><svg width="12" height="12"><circle cx="6" cy="6" r="6"/></svg> Online<div style="margin-left:24px">Held on the web</div></label><label><input type="radio" name="kind"> Offline<div style="margin-left:30px">Held at a venue</div></label></div></form>
<script>console.error('hook ' + window.__hook); fetch('/missing');
const ac = new AbortController(); fetch('/slow', { signal: ac.signal }).catch(() => {}); setTimeout(() => ac.abort(), 100)</script>
</body></html>`;
  // A local server, not file://: the page needs real 404 and aborted requests.
  const server = createServer((req, res) => {
    if (req.url === '/slow') return; // never answers; the page aborts it
    if (req.url === '/private') { res.statusCode = 302; res.setHeader('location', '/login'); return res.end(); }
    if (req.url === '/old') { res.statusCode = 307; res.setHeader('location', '/'); return res.end(); }
    if (req.url === '/away') { res.statusCode = 307; res.setHeader('location', other + '/'); return res.end(); }
    if (req.url === '/gone') { res.statusCode = 404; res.setHeader('content-type', 'text/html'); return res.end('<h1>Not Found</h1>'); } // a static server's own 404 page has a body
    if (req.url === '/login') { res.setHeader('content-type', 'text/html'); return res.end('<form>Sign in</form>'); }
    if (req.url === '/') { res.setHeader('content-type', 'text/html'); return res.end(page); }
    // App shell (inner scroller) and an iframe with several buttons: the keyboard walk must not report a jump or a trap.
    if (req.url === '/shell') { res.setHeader('content-type', 'text/html'); return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0"><div style="position:fixed;inset:0;display:flex;flex-direction:column"><header style="height:60px">Shell</header><div style="flex:1;overflow:auto">${Array.from({ length: 30 }, (_, i) => `<p><button id="b${i}" style="min-height:44px">Item ${i}</button></p>`).join('')}</div></div></body>`); }
    if (req.url === '/frame') { res.setHeader('content-type', 'text/html'); return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><body><button id="before" style="min-height:44px">Before</button><iframe id="emb" title="Embedded" srcdoc="<button>One</button><button>Two</button><button>Three</button>"></iframe><button id="after" style="min-height:44px">After</button></body>`); }
    if (/^\/fixtures\/[\w-]+\.(html|css|json)$/.test(req.url)) { res.setHeader('content-type', { css: 'text/css', json: 'application/json' }[req.url.split('.').pop()] ?? 'text/html; charset=utf-8'); return res.end(readFileSync(join(HERE, '..', 'evals', req.url))); }
    res.statusCode = 404; res.end();
  });
  // A second origin (another port) for a cross-origin move.
  const otherServer = createServer((req, res) => { res.setHeader('content-type', 'text/html'); res.end('<p>elsewhere</p>'); });
  await new Promise(ok => otherServer.listen(0, '127.0.0.1', ok));
  const other = `http://127.0.0.1:${otherServer.address().port}`;
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/`;
  writeFileSync(join(tmp, 'hook.mjs'), "export default page => page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__hook = \"ran\"' });");
  writeFileSync(join(tmp, 'setup-fail.mjs'), "export default page => page.waitForSelector('#only-after-login', { timeout: 500 });");
  const run = async (a, target = url) => { try { const r = await promisify(execFile)('node', [join(HERE, 'capture.mjs'), target, ...a]); return { status: 0, ...r }; } catch (e) { return { status: e.code, stdout: e.stdout, stderr: e.stderr }; } };
  const out = join(tmp, 'ego');
  const cap = await run(['--out', out, '--viewports', '390x844', '--marks', join(tmp, 'findings.json'), '--wait', '300', '--before-goto', join(tmp, 'hook.mjs'), '--hide-fixed']);
  if (cap.status === 3) console.log('capture: skipped (ego-browser not reachable)', cap.stdout.trim());
  else {
    assert.equal(cap.status, 0, cap.stdout + cap.stderr);
    const v = JSON.parse(readFileSync(join(out, 'metrics.json'), 'utf8')).viewports[0];
    assert.ok(v.contrast.some(c => c.ratio === 2.68 && c.samples[0].selector.includes('#low')), 'contrast');
    assert.ok(v.targets.some(t => t.selector.includes('#tiny')), 'target size');
    const name = id => v.targets.find(t => t.selector === id)?.text;
    assert.ok(name('#cb') === 'Select row' && name('#cb2') === 'Row two', 'checkbox named by aria-label / aria-labelledby, not value "on": ' + JSON.stringify(v.targets));
    const tabs = v.clipped.find(c => c.kind === 'scroll-x');
    assert.ok(tabs?.scrollbarHidden && tabs.cutChildren.length === 1, 'hidden scroller with cut item');
    assert.ok(v.clipped.some(c => c.kind === 'ellipsis' && c.selector.includes('#cut')), 'ellipsis');
    assert.ok(!v.clipped.some(c => c.selector.includes('.sr')), 'sr-only ignored');
    assert.ok(!v.targets.some(t => t.selector.includes('.skip')), 'sr-only skip link is not a small target: ' + JSON.stringify(v.targets));
    const al = kind => v.align.filter(a => a.kind === kind);
    assert.ok(al('caption-table').length === 1 && al('caption-table')[0].selector.includes('#cap-bad') && Math.abs(al('caption-table')[0].dx) >= 10, 'caption vs header text x: ' + JSON.stringify(v.align));
    assert.ok(al('badge-text').length === 1 && al('badge-text')[0].selector.includes('#badge-bad') && Math.abs(al('badge-text')[0].dy) >= 4, 'badge vs title centre: ' + JSON.stringify(v.align));
    assert.ok(al('choices-grid').length === 1 && al('choices-grid')[0].dx === 8, 'radios vs grid column x: ' + JSON.stringify(v.align));
    assert.ok(al('helper-indent').length === 1 && al('helper-indent')[0].dx === 6, 'helper-line indent across options: ' + JSON.stringify(v.align));
    assert.ok(v.rowActions.length === 1 && v.rowActions[0].selector.includes('tr.rowlink') && v.rowActions[0].actions[0] === 'View answer', 'clickable row with a button: ' + JSON.stringify(v.rowActions));
    assert.equal(v.ariaDisabled.length, 1, 'aria-disabled listed');
    assert.ok(v.marks[0].box && v.marks[1].boxes.length === 2, 'marks resolved');
    assert.ok(v.console.some(c => c.text === 'hook ran'), '--before-goto ran before the first load: ' + JSON.stringify(v.console));
    assert.ok(v.network.some(n => n.status === 404 && n.url.endsWith('/missing')), '404 listed: ' + JSON.stringify(v.network));
    assert.ok(v.aborted.some(a => a.url.endsWith('/slow')) && !v.network.some(n => n.url.endsWith('/slow')), 'aborted kept out of network: ' + JSON.stringify(v));
    const png = readFileSync(join(out, 'w390.png'));
    assert.equal(png.readUInt32BE(16), 390, 'screenshot is 390 CSS px wide');
    const bad = await run(['--out', join(tmp, 'bad'), '--viewports', '390x844', '--wait', '0', '--setup', join(tmp, 'setup-fail.mjs')]);
    assert.equal(bad.status, 1, bad.stdout + bad.stderr);
    const err = JSON.parse(bad.stdout.trim().split('\n').pop());
    assert.ok(err.error === 'setup failed' && err.finalUrl === url && existsSync(err.shot), bad.stdout);
    const moved = await run(['--out', join(tmp, 'moved'), '--viewports', '390x844', '--wait', '0'], url + 'private');
    assert.equal(moved.status, 1, moved.stdout + moved.stderr);
    const mv = JSON.parse(moved.stdout.trim().split('\n').pop());
    assert.ok(mv.error === 'redirected' && mv.finalUrl.endsWith('/login') && existsSync(mv.shot), moved.stdout);
    // #131: a 404 page (another server on the port, a wrong path) is exit 1, never a measured pass
    const gone = await run(['--out', join(tmp, 'gone'), '--viewports', '390x844', '--wait', '0'], url + 'gone');
    assert.ok(gone.status === 1 && /document status 404/.test(gone.stdout), '404 document fails: ' + gone.stdout + gone.stderr);
    // #137: --viewport-only shoots the window, not the full page
    const vo = await run(['--out', join(tmp, 'vo'), '--viewports', '390x300', '--wait', '0', '--tabs', '0', '--viewport-only']);
    assert.equal(vo.status, 0, vo.stdout + vo.stderr);
    assert.equal(readFileSync(join(tmp, 'vo', 'w390.png')).readUInt32BE(20), 300, '--viewport-only picture is the window height');
    const follow = await run(['--out', join(tmp, 'follow'), '--viewports', '390x844', '--wait', '0'], url + 'old');
    assert.equal(follow.status, 0, follow.stdout + follow.stderr);
    const fv = JSON.parse(readFileSync(join(tmp, 'follow', 'metrics.json'), 'utf8')).viewports[0];
    assert.ok(fv.finalUrl === url && fv.redirectedFrom === url + 'old' && /moved to/.test(follow.stdout), 'same-origin 307 followed and noted: ' + follow.stdout);
    const away = await run(['--out', join(tmp, 'away'), '--viewports', '390x844', '--wait', '0'], url + 'away');
    assert.equal(away.status, 1, away.stdout + away.stderr);
    const aw = JSON.parse(away.stdout.trim().split('\n').pop());
    assert.ok(aw.error === 'redirected' && aw.finalUrl.startsWith(other), 'cross-origin move still stops: ' + away.stdout);
    // Keyboard walk, form fields and mouse-only controls on a fixture (desktop width only: the walk skips phone widths)
    const kb = await run(['--out', join(tmp, 'kb'), '--viewports', '1440x900', '--wait', '0'], url + 'fixtures/keyboard.html');
    assert.equal(kb.status, 0, kb.stdout + kb.stderr);
    const kv = JSON.parse(readFileSync(join(tmp, 'kb', 'metrics.json'), 'utf8')).viewports[0];
    assert.deepEqual(kv.focus.items.map(i => i.kind + ' ' + i.selector).sort(), ['no-indicator #btn-export', 'obscured #memo', 'order #btn-refresh', 'positive-tabindex #to-top'], 'keyboard walk: ' + JSON.stringify(kv.focus));
    assert.ok(kv.pointerOnly.some(p => p.selector === '#btn-save') && kv.focus.reached === 'end', 'mouse-only span and walk end');
    for (const [path, check] of [['shell', f => !f.items.length && f.reached === 'end' && f.steps === 30], ['frame', f => f.reached === 'end' && f.sequence.at(-1) === 'After' && !f.items.some(i => i.kind === 'trap')]]) {
      const r = await run(['--out', join(tmp, path), '--viewports', '1440x900', '--wait', '0'], url + path);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      const f = JSON.parse(readFileSync(join(tmp, path, 'metrics.json'), 'utf8')).viewports[0].focus;
      assert.ok(check(f), `${path}: ` + JSON.stringify(f));
    }
    // #147: app shell (only the inner box scrolls): the full shot is grown to that box's length, not one window tall
    const sv = JSON.parse(readFileSync(join(tmp, 'shell', 'metrics.json'), 'utf8')).viewports[0], sp = readFileSync(join(tmp, 'shell', 'w1440.png'));
    assert.ok(sv.innerScroll?.hidden > 0 && sv.innerScroll.stillHidden <= 1 && sp.readUInt32BE(20) >= 900 + sv.innerScroll.hidden - 2, 'app shell full shot: ' + JSON.stringify(sv.innerScroll) + ' png h ' + sp.readUInt32BE(20));
    // Form fields, and the --reflow passes: overflow only at 320, a label cut only by text-only 200%, a box cut only by text spacing, layout shift.
    const fs = await run(['--out', join(tmp, 'fs'), '--viewports', '1440x900', '--wait', '0'], url + 'fixtures/form-signup.html');
    assert.equal(fs.status, 0, fs.stdout + fs.stderr);
    const ff = JSON.parse(readFileSync(join(tmp, 'fs', 'metrics.json'), 'utf8')).viewports[0].formFields.map(f => f.kind + ' ' + f.selector);
    for (const k of ['placeholder-only #email', 'label-not-linked #phone', 'required-unmarked #birth', 'auth-autocomplete-off #pw', 'paste-blocked #pw2']) assert.ok(ff.includes(k), `formFields ${k}: ` + JSON.stringify(ff));
    const ly = await run(['--out', join(tmp, 'ly'), '--reflow', '--wait', '300'], url + 'fixtures/layout.html');
    assert.equal(ly.status, 0, ly.stdout + ly.stderr);
    const lv = Object.fromEntries(JSON.parse(readFileSync(join(tmp, 'ly', 'metrics.json'), 'utf8')).viewports.map(v => [v.width, v]));
    const sels = l => (l ?? []).map(c => c.selector);
    assert.ok(sels(lv[320].overflow.offenders).includes('#schedule') && !sels(lv[390].overflow.offenders).includes('#schedule'), 'reflow overflow only at 320: ' + JSON.stringify(lv[320].overflow));
    assert.ok(sels(lv[1440].textZoom?.clipped).includes('#tag') && !sels(lv[1440].clipped).includes('#tag'), 'text-only 200% cuts #tag: ' + JSON.stringify(lv[1440].textZoom));
    assert.ok(sels(lv[1440].textSpacing?.clipped).includes('#summary'), 'text spacing cuts #summary: ' + JSON.stringify(lv[1440].textSpacing));
    assert.ok(Object.values(lv).some(v => v.cls?.score > 0.1), 'layout shift: ' + JSON.stringify(Object.values(lv).map(v => v.cls)));
    // #88: clean.html has a pointer-events:none fixed toast layer over the page and a CSS ::after required mark: nothing to report.
    // Its --setup clicks plain text mid-form (Chrome moves the Tab start there): the walk must still start at the top (이름, not 담당 업무).
    writeFileSync(join(tmp, 'click-text.mjs'), `export default async page => {
  const p = await page.evaluate(() => { const r = document.querySelector('#profile .help').getBoundingClientRect(); return { x: r.left + 4, y: r.top + r.height / 2 }; });
  for (const type of ['mousePressed', 'mouseReleased']) await page.cdp('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
};`);
    const cl = await run(['--out', join(tmp, 'cl'), '--viewports', '1440x900', '--wait', '0', '--setup', join(tmp, 'click-text.mjs')], url + 'fixtures/clean.html');
    assert.equal(cl.status, 0, cl.stdout + cl.stderr);
    const cv = JSON.parse(readFileSync(join(tmp, 'cl', 'metrics.json'), 'utf8')).viewports[0];
    assert.ok(cv.focus.sequence[0].startsWith('이름') && cv.focus.steps >= 7, 'walk starts at the top after a --setup click: ' + JSON.stringify(cv.focus.sequence));
    assert.ok(!cv.focus.items.length && !cv.formFields.length && !cv.names.length, 'clean: ' + JSON.stringify({ focus: cv.focus.items, form: cv.formFields, names: cv.names }));
    // names: unnamed icon button and repeated 보기 buttons; --fail: generic error, retry that does not request, silent empty list; no request = unchecked
    const lt8 = await run(['--out', join(tmp, 'lt'), '--viewports', '1440x900', '--wait', '0'], url + 'fixtures/list-thumbs.html');
    assert.equal(lt8.status, 0, lt8.stdout + lt8.stderr);
    const nm = JSON.parse(readFileSync(join(tmp, 'lt', 'metrics.json'), 'utf8')).viewports[0].names.map(n => n.kind + ' ' + n.selector + (n.name ? ' ' + n.name : ''));
    assert.ok(nm.includes('unnamed #filter') && nm.some(n => n.startsWith('same-name') && n.endsWith('보기')), 'names: ' + JSON.stringify(nm));
    const ds = await run(['--out', join(tmp, 'ds'), '--viewports', '1440x900', '--wait', '0', '--fail', 'items.json=500', '--fail', 'items.json=empty', '--fail', 'nothing-matches', '--fail', 'items.json=[{"round":9,"seller":"X","amount":1}]'], url + 'fixtures/data-states.html');
    assert.equal(ds.status, 0, ds.stdout + ds.stderr);
    const dv = JSON.parse(readFileSync(join(tmp, 'ds', 'metrics.json'), 'utf8')).viewports[0];
    const kinds = dv.failure.map(f => f.issues.map(i => i.kind + ' ' + i.selector).sort().join(','));
    assert.deepEqual(kinds, ['generic-error #list-error,retry-no-request #retry', 'empty-silent body', '', ''], '--fail issues (a JSON list with rows is not judged empty): ' + JSON.stringify(dv.failure));
    assert.ok(dv.failure[3].intercepts >= 1, 'JSON body answered');
    // PR #119 review M1: a --setup that waits for rows throws in the failed state; the request was caught, but the check did not run: unchecked, not a pass
    writeFileSync(join(tmp, 'wait-rows.mjs'), "export default page => page.waitForSelector('#items tr', { timeout: 1500 });");
    const dw = await run(['--out', join(tmp, 'dw'), '--viewports', '1440x900', '--wait', '0', '--tabs', '0', '--setup', join(tmp, 'wait-rows.mjs'), '--fail', 'items.json=500'], url + 'fixtures/data-states.html');
    assert.equal(dw.status, 0, dw.stdout + dw.stderr);
    const wv = JSON.parse(readFileSync(join(tmp, 'dw', 'metrics.json'), 'utf8')).viewports[0];
    assert.ok(wv.failure[0].intercepts >= 1 && wv.failure[0].error && wv.unchecked.some(u => u.check === 'fail' && /check failed/.test(u.reason)) && /CHECK FAILED/.test(dw.stdout), 'setup failure after a caught request is unchecked: ' + JSON.stringify({ failure: wv.failure, unchecked: wv.unchecked }));
    assert.ok(dv.failure[0].intercepts >= 1 && dv.failure[2].intercepts === 0 && dv.unchecked.some(u => u.check === 'fail' && u.pattern === 'nothing-matches') && existsSync(join(tmp, 'ds', dv.failure[0].shot)), 'intercepts and unchecked: ' + JSON.stringify(dv.unchecked));
    console.log('ego capture: ok');
  }
  server.close(); otherServer.close();
}
console.log('selftest ok');
