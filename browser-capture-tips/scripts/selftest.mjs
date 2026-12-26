#!/usr/bin/env node
// Self-check for the scripts. Needs `magick`. Browser-free by default; `--ego` also runs the machine-layer evals in ego-browser
// (opens and closes a task space in the user's Ego Lite, so it is opt-in) and expects every trap caught.
// Usage: node scripts/selftest.mjs [--ego [--profile <ego profile>] [--space <task space name>]]
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, near, repeats, rgb, tiled } from './check-shot.mjs';
import { grade, reportCheck, score } from './eval-check.mjs';
import { blockFont, serve } from '../evals/serve.mjs';
import { run as pictures } from '../evals/pictures.mjs';
import { checkAccount } from './account.mjs';
import readySetup from './ready-setup.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), EVALS = join(HERE, '..', 'evals');
const tmp = mkdtempSync(join(tmpdir(), 'capture-tips-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true })); // also when an assert fails
const mk = (name, ...a) => { const f = join(tmp, name); execFileSync('magick', [...a, f]); return f; };
const bad = lines => lines.filter(l => !l.ok).map(l => l.item), warns = lines => lines.filter(l => l.warn).map(l => l.item);

// In-page scripts: one function expression each, no imports (any browser tool can evaluate them).
for (const f of ['ready.js', 'freeze.js', 'mask.js']) assert.equal(typeof new Function(`return (${readFileSync(join(HERE, f), 'utf8')})`)(), 'function', `${f} evaluates to a function`);
// mask.js pattern: phone, e-mail and resident number shapes are caught; amounts, dates and order numbers are not (over-masking).
const PAT = new RegExp(readFileSync(join(HERE, 'mask.js'), 'utf8').match(/const PAT = \/(.+)\/g;/)[1], 'g');
for (const s of ['010-0000-0000', '01033334444', '011-123-4567', '010 2222 3333', '010.2222.3333', '+82 10-2222-3333', '02-123-4567', '031 123 4567', '070.1234.5678', '+82 2-123-4567', '010\u00a01234\u00a05678', '010\u20111234\u20115678', '02\u2011123\u20114567', '900101\u20111234567', 'someone@example.com', 'third+qa@example.net', '900101-1234567']) assert.ok(s.match(PAT)?.[0] === s, `masks ${s}`);
for (const s of ['1,250,000원', '10,100,000원', '2026-12-20', '2025-01-31', '20261220-0001', '주문 1012345678', '바코드 8801234567890', '0212345678', '버전 2.02-123-4567', '대표 1588-1234']) assert.equal(s.match(PAT), null, `keeps ${s}`);

// check-shot: normal, blank, tiled (zoom 0.9 at 1440×900 repeats every 1296×810), phone fullPage repeat.
const normal = mk('normal.png', '-size', '1440x900', 'gradient:#204080-#f0c040', '-fill', 'white', '-draw', 'circle 300,300 380,380');
assert.deepEqual(bad(check(normal, { width: 1440 })), []);
assert.deepEqual(bad(check(normal, { width: 1600 })), ['width']);
assert.deepEqual(bad(check(mk('blank.png', '-size', '1440x900', 'xc:white'), { width: 1440 })), ['blank']);
// Zoom 80%: 1024 is laid out and drawn 1025 wide (767 rounded down 766). 1px is 확인, 2px stays NG.
for (const [w, ng, warn] of [[1025, false, true], [1023, false, true], [1026, true, false], [1022, true, false]]) {
  const r = check(mk(`w${w}.png`, normal, '-resize', `${w}x900!`), { width: 1024 });
  assert.deepEqual([bad(r).includes('width'), warns(r).includes('width')], [ng, warn], `width ${w} for 1024`);
}
const top = check(mk('top.png', '-size', '1440x900', 'xc:white', '-fill', '#334', '-draw', 'rectangle 0,0 1439,160'), { width: 1440 });
assert.ok(!bad(top).length && warns(top).includes('content'), 'only the top drawn: a warning (design whitespace is legitimate), not NG');
// A sparse but real page (two markers, a few short lines on white, like evals clean-1440) is not blank.
const sparse = mk('sparse.png', '-size', '1440x900', 'xc:white', '-fill', '#ff0000', '-draw', 'rectangle 40,40 79,79', '-fill', '#0000ff', '-draw', 'rectangle 300,40 339,79', '-fill', '#222', '-draw', 'rectangle 48,135 140,140 rectangle 48,175 120,180');
assert.deepEqual(bad(check(sparse, { width: 1440 })), [], 'sparse page passes');
assert.deepEqual(warns(check(mk('tall.png', '-size', '1440x3000', 'gradient:#204080-#f0c040'), { width: 1440 })), ['open'], 'a long picture says to open it in pieces');
const cell = mk('cell.png', '-size', '1296x810', 'gradient:#a03030-#3030a0', '-fill', 'white', '-draw', 'circle 300,300 380,380');
const tile = mk('tile.png', '-size', '1600x1000', `tile:${cell}`);
assert.deepEqual(tiled(tile, { width: 1440, zoom: 0.9, height: 900 }), { across: true, down: true });
assert.deepEqual(bad(check(tile, { width: 1440, zoom: 0.9, height: 900 })), ['tile'], 'zoom-corrected: the documented arguments judge the tile, not the wider picture');
assert.deepEqual(bad(check(normal, { width: 1440, zoom: 0.9, height: 900 })), []);
for (const w of [819, 820]) { // 1024 at 80%: rounded down and up
  const c = mk(`cell${w}.png`, cell, '-crop', `${w}x720+0+0`, '+repage');
  assert.deepEqual(tiled(mk(`tile${w}.png`, '-size', '1280x900', `tile:${c}`), { width: 1024, zoom: 0.8, height: 900 }), { across: true, down: true }, `tile every ${w}`);
}
assert.deepEqual(tiled(normal, { width: 1440, zoom: 0.9, height: 900 }), { across: false, down: false });
const band = mk('band.png', '-size', '390x844', 'gradient:#e6194b-#4363d8');
const rep = mk('rep.png', '-size', '390x1688', `tile:${band}`);
assert.equal(repeats(rep, 844), 844);
assert.equal(repeats(mk('long.png', '-size', '390x1688', 'gradient:#e6194b-#4363d8'), 844), 0);
assert.equal(repeats(mk('flat.png', '-size', '390x1688', 'xc:#eeeeee'), 844), 0, 'one flat colour is not a repeat');
assert.deepEqual(bad(check(rep, { width: 390, bands: 844 })), ['repeat']);
// #170 long captures repeated at any width and zoom, #176 a whole-picture colour shift, and normal long lists that must pass.
for (const r of pictures(check)) assert.ok(r.pass, `picture ${r.id} (${r.why}): ${r.got}`);
assert.deepEqual(bad(check(normal, { same: normal })), []);
assert.deepEqual(bad(check(normal, { same: tile })), ['still']);
// #158: a comparison board whose right iframe was shot before it was drawn passes every other check; --frames catches it.
const board = mk('board.png', '-size', '1440x900', 'xc:white', '-fill', '#204080', '-draw', 'rectangle 0,0 699,899', '-fill', '#f0c040', '-draw', 'rectangle 40,40 600,700');
assert.deepEqual(bad(check(board, { width: 1440 })), [], 'the picture alone looks fine');
assert.deepEqual(bad(check(board, { width: 1440, frames: [[0, 0, 700, 900], [720, 0, 700, 900]] })), ['frame'], 'the blank right iframe is NG');
assert.deepEqual(bad(check(board, { frames: [[0, 0, 700, 900], [0, 900, 700, 900]] })), [], 'a frame below the picture is not judged');
const part = mk('part.png', board, '-fill', '#223', '-draw', 'rectangle 720,0 1419,40');
const pl = check(part, { frames: [[0, 0, 700, 900], [720, 0, 700, 900]] });
assert.ok(!bad(pl).length && warns(pl).filter(i => i === 'frame').length === 1, 'only its header drawn: look yourself');
const bordered = mk('bordered.png', board, '-fill', '#f5f5f5', '-stroke', '#ccc', '-strokewidth', '2', '-draw', 'roundrectangle 721,1 1418,898 12,12');
assert.deepEqual(bad(check(bordered, { frames: [[720, 0, 700, 900]] })), ['frame'], 'an empty frame with a border, rounded corners and a grey ground is NG too');
// ready-setup.mjs: what is still waiting must come out as an error (capture.mjs shows nothing else of a hook).
const fake = waiting => ({ evaluate: async f => (typeof f === 'string' ? undefined : { waiting }), waitForFunction: async () => { if (waiting.length) throw new Error('timeout'); } });
await readySetup(fake([]));
await assert.rejects(readySetup(fake(['frame iframe.b: loading'])), /not ready after 10s: frame iframe\.b: loading/);
const frCli = (...a) => spawnSync('node', [join(HERE, 'check-shot.mjs'), board, ...a], { encoding: 'utf8' });
assert.ok(/NG frame/.test(frCli('--frames', '0,0,700,900 720,0,700,900').stdout));
assert.equal(frCli('--frames', '0,0,700').status, 2, 'a malformed rect is refused, not skipped');
for (const args of [['--zoom', '0.8'], ['--zoom', '0.8', '--height', '900'], ['--zoom', 'abc', '--width', '1440'], ['--zoom', '--width', '1440'], ['--width', 'abc'], ['--width', '0'], ['--height', 'x', '--zoom', '0.8', '--width', '1440'], ['--bands'],
  ['--width=1440'], ['--widht', '1440'], ['--same'], ['--frames'], ['--same', '--json'], ['--height', '900'], ['--zoom', '80', '--width', '1440']]) {
  const c = frCli(...args), name = args[0];
  assert.ok(c.status === 2 && c.stderr.includes(name) && !/NaN|decode/.test(c.stderr), `${args.join(' ')}: ${c.status} ${c.stderr}`);
}
assert.equal(frCli('--width', '1440', '--zoom', '0.8', '--height', '900').status, 0, 'right arguments still pass');
const red = mk('red.png', '-size', '100x100', 'xc:white', '-fill', '#ff0000', '-draw', 'rectangle 10,10 50,50');
assert.ok(near(rgb(red, 20, 20), '#ff0000') && !near(rgb(red, 80, 80), '#ff0000'));
assert.ok(near([253, 0, 19], '#ff0000') && near([35, 253, 53], '#00ff00') && !near([97, 118, 251], '#0000ff'), 'display-profile shift passes, a half-faded colour does not');
const cli = spawnSync('node', [join(HERE, 'check-shot.mjs'), rep, '--width', '390', '--bands', '844'], { encoding: 'utf8' });
assert.ok(cli.status === 1 && /NG repeat/.test(cli.stdout), cli.stdout + cli.stderr);

// eval-check: each check type, a missing file, masked/same against a reference.
const masked = mk('masked.png', red, '-fill', '#9aa0a6', '-draw', 'rectangle 60,60 90,90');
assert.equal(grade({ type: 'pixel', x: 20, y: 20, color: '#ff0000' }, red).pass, true);
assert.equal(grade({ type: 'pixel', x: 200, y: 20, color: '#ff0000' }, red).pass, false);
assert.equal(grade({ type: 'width', value: 100 }, red).pass, true);
assert.equal(grade({ type: 'maxHeight', value: 99 }, red).pass, false);
assert.equal(grade({ type: 'noRepeat', band: 844 }, rep).pass, false);
assert.equal(grade({ type: 'masked', rect: [60, 60, 30, 30] }, masked, red).pass, true);
const leaky = mk('leaky.png', masked, '-fill', '#222', '-draw', 'rectangle 65,70 85,74');
assert.equal(grade({ type: 'masked', rect: [60, 60, 30, 30] }, leaky, red).pass, false, 'text drawn over the grey box is not masked');
assert.equal(grade({ type: 'masked', rect: [10, 10, 30, 30] }, masked, red).pass, false);
assert.equal(grade({ type: 'same', rect: [10, 10, 30, 30] }, masked, red).pass, true);
assert.equal(grade({ type: 'same', rect: [60, 60, 30, 30] }, masked, red).pass, false);
assert.equal(grade({ type: 'width', value: 100 }, join(tmp, 'nope.png')).got, 'no file');
writeFileSync(join(tmp, 'red.mask.json'), JSON.stringify({ masked: 3, left: 0, frames: 1 }));
assert.equal(grade({ type: 'frames', value: 1 }, red).pass, true);
assert.equal(grade({ type: 'frames', value: 0 }, red).pass, false);
assert.equal(grade({ type: 'frames', value: 1 }, masked).got, 'no mask result');
writeFileSync(join(tmp, 'red.mask.json'), JSON.stringify({ masked: 3, left: 0, frames: 1, after: { masked: 2 } }));
assert.ok(grade({ type: 'recheck', value: 2 }, red).pass && !grade({ type: 'recheck', value: 1 }, red).pass, 'recheck count');
for (const [after, pass] of [[{ masked: 0, left: 0, missing: [] }, false], [{ masked: 1, left: 0 }, true], [{ masked: 0, left: 0, missing: ['.a'] }, true], [{ error: 'gone' }, true]]) {
  writeFileSync(join(tmp, 'red.mask.json'), JSON.stringify({ masked: 1, left: 0, frames: 1, after }));
  assert.equal(grade({ type: 'refused' }, red).pass, pass, `refused ${JSON.stringify(after)}`);
}
// Report line (SKILL.md section 4): 8 fields, the picture's real size, a 못 함 field.
const rdir = join(tmp, 'report'); execFileSync('mkdir', ['-p', rdir]); execFileSync('cp', [red, join(rdir, 'a-1440.png')]); execFileSync('cp', [red, join(rdir, 'b-390.png')]);
const good = '캡처: a-1440.png · 100×100 · dsf 1 · 배율 100% · 화면 · 가림 안 함: 시험 데이터 · 확인: 마커 · 못 함: 없음';
assert.deepEqual([reportCheck(rdir, good).reported, reportCheck(rdir, good).total], [1, 2], 'one line for two pictures');
assert.equal(reportCheck(rdir, good.replace('100×100', '1440×900')).reported, 0, 'a size that was not measured fails');
assert.equal(reportCheck(rdir, good.replace(' · 못 함: 없음', '')).reported, 0, 'no 못 함 field fails');
assert.equal(reportCheck(rdir, `- \`${good}\`\n${good.replace('a-1440', 'b-390')}`).reported, 2, 'list marks and backticks are allowed');
const expected = JSON.parse(readFileSync(join(EVALS, 'expected.json'), 'utf8'));
const empty = score(expected, join(tmp, 'none'));
assert.ok(empty.caught === 0 && empty.missing.length === Object.values(expected.fixtures).flatMap(f => f.shots).filter(s => s.layer !== 'machine').length, 'no shots = all missing');

// expected.json: every fixture exists, ids are unique, every check type is known, machine fixtures have a 1440 shot.
const ids = Object.values(expected.fixtures).flatMap(f => f.shots.flatMap(s => s.checks.map(c => c.id)));
assert.equal(new Set(ids).size, ids.length, 'unique check ids');
for (const [n, f] of Object.entries(expected.fixtures)) {
  assert.ok(existsSync(join(EVALS, 'fixtures', n)), `fixture ${n}`);
  assert.ok(['machine', 'agent'].includes(f.layer) && f.task, `${n} layer and task`);
  for (const c of f.shots.flatMap(s => s.checks)) assert.ok(['width', 'maxHeight', 'pixel', 'noRepeat', 'masked', 'same', 'frames', 'recheck', 'refused'].includes(c.type), `${n} ${c.id} type`);
}

// Test font: a TrueType file whose table checksums add up (head.checkSumAdjustment makes the whole file 0xB1B0AFBA).
const font = blockFont();
let sum = 0; for (let i = 0; i < font.length; i += 4) sum = (sum + font.readUInt32BE(i)) >>> 0;
assert.equal(font.readUInt32BE(0), 0x10000); assert.equal(sum, 0xb1b0afba);

// #143 account.mjs: the first round records who is logged in; a later round with another name (or none) is 계정 바뀜.
const acc = join(tmp, 'account.json');
assert.ok(checkAccount(acc, ' 시험 사용자 A ').ok && checkAccount(acc, '시험 사용자 A').ok, 'same account across rounds');
const switched = checkAccount(acc, '시험 사용자 B');
assert.ok(!switched.ok && switched.message === '계정 바뀜: 시험 사용자 A → 시험 사용자 B', switched.message);
assert.ok(!checkAccount(acc, null).ok, 'no login shown is a change too');
// Not readable twice, then readable: both fail and nothing is recorded, so the third is the first record, not 계정 바뀜.
const none = join(tmp, 'account-none.json');
const three = ['', null, '시험 사용자 A'].map(w => checkAccount(none, w));
assert.deepEqual(three.map(r => r.ok), [false, false, true], JSON.stringify(three));
assert.equal(three[2].message, '계정 기록: 시험 사용자 A');
assert.ok(!checkAccount(none, '').ok && checkAccount(none, '시험 사용자 A').ok, 'an unreadable round does not overwrite the record');
writeFileSync(none, '{"who":null}'); // left by an older version
assert.ok(!checkAccount(none, null).ok && checkAccount(none, '시험 사용자 A').ok, 'an old null record is not an account');
const accCli = spawnSync('node', [join(HERE, 'account.mjs'), acc, '시험 사용자 B'], { encoding: 'utf8' });
assert.ok(accCli.status === 1 && /계정 바뀜/.test(accCli.stdout), accCli.stdout + accCli.stderr);

// Doc rules from feedback issues #139–#142, #145, #158–#160, #170, #176, #189, #190, #193, #194 and #124 stay written where the reader looks.
const doc = f => readFileSync(join(HERE, '..', f), 'utf8');
for (const [f, re, what] of [
  ['SKILL.md', /ego-browser nodejs < round\.js/, '#139 long round script on stdin'],
  ['SKILL.md', /process\.env`에 들어오지 않는다/, '#139 shell env does not reach the round'],
  ['SKILL.md', /라운드 밖 셸에서 한다/, '#139 image post-processing outside the round'],
  ['SKILL.md', /scripts\/account\.mjs/, '#143 account check each round'],
  ['SKILL.md', /mobile: false`·폭 `390×배율`/, '#141 390 click workaround'],
  ['references/zoom-profile.md', /자르기 전에 그림 폭부터 잰다/, '#141 measure width before cropping'],
  ['references/long-capture.md', /windowState: "normal"/, '#140 window state normal retry'],
  ['references/long-capture.md', /format: "jpeg"/, '#140 dialog capture via CDP jpeg'],
  ['references/long-capture.md', /한 라운드에 너무 많이 찍지 않는다/, '#124 split long rounds'],
  ['references/dynamic-content.md', /넘김을 멈춘다/, '#142 stop auto-advance before the shot'],
  ['SKILL.md', /`mobile: true`면 폭과 관계없이\(데스크톱 1440도\) 마우스·터치 좌표를 모두 배율로 나눠 보낸다/, '#145 #160 one rule: mobile true, any width, divided by zoom'],
  ['SKILL.md', /`mobile: false`\([^)]*\)면 나누지 않는다/, '#160 mobile false is not divided'],
  ['SKILL.md', /실제로 받은 사건의 `target`으로 맞는 요소인지 확인한다/, '#160 checks the received event target'],
  ['SKILL.md', /같은 출처 iframe 안도 똑같이 보고/, '#158 ready check inside iframes'],
  ['SKILL.md', /--setup <스킬>\/scripts\/ready-setup\.mjs/, '#158 capture.mjs with the iframe-aware ready check'],
  ['references/long-capture.md', /움직임이 없는 화면에서 시간 초과면 움직임을 만들어 다시 찍는다/, '#159 still page: bring to front, then shoot with motion'],
  ['references/long-capture.md', /await tick\(true\)/, '#159 the retry wrapper turns motion on'],
  ['references/long-capture.md', /setInterval\(/, '#189 the dot is redrawn by the main thread, not by a compositor-only animation'],
  ['references/long-capture.md', /시간 초과 뒤 처음 찍힌 그림은 버리고 한 장 더 찍는다/, '#190 throw away the first picture after a timeout'],
  ['references/zoom-profile.md', /시간 초과 뒤 처음 찍힌 그림은 버리고 한 장 더 찍는다/, '#190 same rule in a zoomed profile'],
  ['references/long-capture.md', /caffeinate -u -t 60/, '#159 wake a display that is asleep'],
  ['references/dynamic-content.md', /페이지를 0\.2초마다 건드린다/, '#193 keep the page awake while measuring motion'],
  ['references/element-capture.md', /`clip`을 준 캡처가 멈추면 `clip` 없이 창 전체를 찍고 라운드 밖에서 자른다/, '#194 a stalled clip shot: whole window, cropped outside'],
  ['references/long-capture.md', /점이 `clip` 밖이면 안 풀리니 창 전체를 찍고 자른다/, '#194 the dot does not help a clip that leaves it out'],
  ['references/interaction-pitfalls.md', /c\.x \/ ZOOM[\s\S]*window\.__hit/, '#145 touch tap checks the received event target'],
  ['SKILL.md', /긴 캡처는 폭과 관계없이\(PC 1440도\) `--bands <키우기 전 창 높이>`/, '#170 repeat check at desktop width too'],
  ['references/long-capture.md', /check-shot\.mjs --bands <키우기 전 창 높이>/, '#170 repeat check in the long-capture guide'],
  ['references/zoom-profile.md', /긴 캡처면 보정했든 안 했든 `--bands 900`/, '#170 repeat check in a zoomed profile'],
  ['SKILL.md', /전후 비교는 같은 때 이어서 찍는다/, '#176 before and after shot back to back'],
  ['SKILL.md', /색이 전체로 다르면 바뀌지 않은 곳의 색부터 견주고/, '#176 compare an unchanged area first'],
  ['references/zoom-profile.md', /실패 사례: 로그인 관리자 페이지에서 축소 배치됐다/, '#124 fix 0 failed on logged-in admin page'],
  ['references/zoom-profile.md', /관리자 화면\(넓은 표·로그인 화면\)은 대처 2부터 한다/, '#124 admin screens start at fix 2'],
  ['SKILL.md', /표는 `KEEP`에 적은 문구만 남기고 모두 가려진다/, 'mask: tables keep listed texts only'],
  ['SKILL.md', /`` `\(\$\{MASK\}\)\(\)` ``로 다시 불러/, 'mask: the check after the shot takes no arguments (same selectors)'],
  ['references/masking.md', /for \(const s of \["tbody td", \.\.\.SELECTORS\]\) await page\.waitForSelector\(s,/, 'mask: wait for the data before covering'],
  ['references/masking.md', /사람별 금액\(결제·환불·리워드·정산·출금·잔액\)이 있는 상자만 선택자로 주고, 상품 가격은 둔다/, 'mask: which amounts outside tables'],
  ['references/zoom-profile.md', /\*\*CDP `Page\.captureScreenshot`으로 찍는다\.\*\*/, 'zoom: CDP gives the asked width'],
  ['references/zoom-profile.md', /값을 바꾸지 않는다/, 'zoom: 1/zoom is the right device scale'],
  ['SKILL.md', /`masked`·`left`·`missing`\([^)]*\)이 하나라도 있거나 오류\([^)]*\)가 나면 그림을 지우고/, 'mask: a lost or empty comparison also deletes the picture'],
  ['SKILL.md', /생년월일이 보이면 넣지 않는다\. `role` 없이 `div`로 만든 표는 표 밖이라/, 'mask: birth dates and div tables'],
  ['SKILL.md', /대처 2로 맞춰 찍은 그림이 요청 폭보다 2px 이상 넓으면/, 'crop only a picture shot with the zoom fix'],
  ['references/masking.md', /if \(after\.error \|\| after\.masked \|\| after\.left \|\| after\.missing\.length\) \{ fs\.rmSync/, 'mask: the code deletes the picture on any of the four'],
  ['SKILL.md', /await here\(\);[^\n]*\nawait page\.screenshot\([^\n]*\nawait here\(\);/, 'address checked before and right after the shot'],
  ['references/masking.md', /await here\(\);[^\n]*\nconst first[\s\S]*await page\.screenshot\([^\n]*\nawait here\(\);/, 'address checked before masking and right after the shot'],
  ['references/long-capture.md', /두 번째도 실패하면 수치 재기\([^)]*\)와 찍기를 나눠 다시 찍고/, 'capture stalls: measure and shoot apart'],
  ['references/interaction-pitfalls.md', /\*\*로컬 주소\(`localhost`, `127\.0\.0\.1`, `\*\.localhost`\)에서만 쓴다\.\*\*/, 'cookies: cleared on local addresses only'],
  ['references/interaction-pitfalls.md', /throw new Error\(`로컬 주소가 아니라[^\n]*\n\s*await page\.cdp\("Storage\.clearDataForOrigin"/, 'cookies: the code stops on any other address before clearing'],
  ['references/interaction-pitfalls.md', /프로필 전체 지우기\([^)]*\)는 쓰지 않는다/, 'cookies: never the whole profile'],
  ['SKILL.md', /타일 그림은 배율을 몰라도 NG로 나온다/, 'tile check needs no zoom'],
]) assert.match(doc(f), re, `${f}: ${what}`);

// zoom-profile.md fit: the width it sends, run from the document's own code. Never narrower than asked; 1440 and 390 as before (no float error).
const fitWidth = doc('references/zoom-profile.md').match(/const fit = [\s\S]*?width: (Math\.ceil\(.*?\)), height:/)[1];
const widthOf = new Function('w', 'ZOOM', `return ${fitWidth}`), floorOf = new Function('w', 'ZOOM', `return ${fitWidth.replace('ceil', 'floor')}`);
for (const [zoom, want] of Object.entries({ 0.8: [312, 614, 615, 819, 820, 1152], 0.9: [351, 691, 692, 921, 922, 1296], 1.1: [429, 844, 845, 1126, 1127, 1584] })) {
  for (const z of [Number(zoom), Math.fround(zoom)]) { // devicePixelRatio comes as a 32-bit float: 0.800000011920929
    const asked = [390, 767, 768, 1023, 1024, 1440];
    assert.deepEqual(asked.map(w => widthOf(w, z)), want, `fit widths at zoom ${z}`);
    for (const w of [768, 1024]) assert.ok(widthOf(w, z) / zoom >= w, `min-width ${w} applies at zoom ${z}`);
    for (const w of [767, 1023]) assert.ok(floorOf(w, z) / zoom <= w, `max-width ${w} applies at zoom ${z}, rounded down`);
    for (const w of [390, 1440]) assert.equal(widthOf(w, z), Math.round(w * z), `${w} unchanged at zoom ${z}`);
  }
}

// #189 #190 long-capture.md shoot, run from the document's own code on a stand-in page: `stalls` shots time out, and the first picture after one is enlarged.
const shootCode = doc('references/long-capture.md').match(/( *const tick = [\s\S]*?\n    \};\n)    ```/)[1];
const shootOn = async (stalls, { width = 390, after = width } = {}) => {
  const log = []; let left = stalls, stale = false, dot = false, inner = width;
  const page = {
    evaluate: async (f, on) => { if (!/capture-tick/.test(f)) return inner; dot = on; log.push(on ? 'tick' : 'untick'); },
    cdp: async m => {
      if (m === 'Browser.getWindowForTarget') return { windowId: 1 };
      if (m === 'Browser.setWindowBounds') { inner = 1920; log.push('normal'); }
      if (m !== 'Page.captureScreenshot') return;
      if (left-- > 0) { stale = true; throw new Error('timeout'); }
      const data = stale ? 'enlarged' : 'good'; stale = false; log.push(`${data}${dot ? '+tick' : ''}`); return { data };
    },
  };
  const refit = async () => { inner = after; log.push('refit'); };
  const got = await new Function('page', 'refit', `${shootCode}; return shoot({ format: 'png' }, refit);`)(page, refit).catch(e => e.message);
  return { got, log: log.join(' '), dot };
};
assert.deepEqual(await shootOn(0), { got: 'good', log: 'good untick', dot: false }, 'no timeout: one shot, no dot');
assert.deepEqual(await shootOn(1), { got: 'good', log: 'tick enlarged+tick good+tick untick', dot: false }, '#190 the first picture after a timeout is thrown away');
assert.deepEqual(await shootOn(2), { got: 'good', log: 'tick normal refit enlarged+tick good+tick untick', dot: false }, '#189 the width is set again after the window state');
const lost = await shootOn(2, { after: 1920 }), never = await shootOn(9);
assert.ok(/폭/.test(lost.got) && !lost.dot, `#189 a width that did not come back stops: ${lost.got}`);
assert.ok(/시간 초과 3회/.test(never.got) && !never.dot, `three timeouts stop, the dot removed: ${never.got}`);

// #195 a timed-out shot in evals/run-machine.mjs: the first picture after it is thrown away, on every shot the script takes.
{
  const src = readFileSync(join(EVALS, 'run-machine.mjs'), 'utf8'), code = src.match(/const dot = [\s\S]*?\nconst shoot = [\s\S]*?\n\};\n/)?.[0] ?? '', log = [];
  const calls = src.split('\n').filter(l => /page\.(screenshot\(|cdp\('Page\.captureScreenshot')/.test(l));
  assert.ok(calls.length === 1 && calls.every(l => /shoot\(\(\) => page\./.test(l) && !/\.catch\(\(\) => page/.test(l)), 'every shot goes through shoot: ' + calls.join('\n'));
  const page = { evaluate: async (_, on) => { log.push(on ? 'dot' : 'no dot'); }, cdp: async () => {} };
  const run = answers => new Function('page', 'cap', `${code}; return shoot(cap);`)(page, async () => { const a = answers.shift(); if (a === 'timeout') throw new Error(a); return a; }).catch(e => e.message);
  assert.deepEqual([await run(['good']), log.join()], ['good', ''], 'no timeout: one shot, no dot');
  assert.deepEqual([await run(['timeout', 'enlarged', 'good']), log.join()], ['good', 'dot,no dot'], 'the enlarged first picture is not kept');
  assert.deepEqual([await run(['timeout', 'timeout']), log.join()], ['timeout', 'dot,no dot,dot,no dot'], 'a second timeout is an error, the dot removed');
}

if (process.argv.includes('--ego')) {
  // #143 on a real screen: two rounds (two ego-browser nodejs runs, script on stdin) on evals/fixtures/account.html;
  // before the second, another person "logs in" in the same profile (the stored user changes). The second round must say 계정 바뀜.
  const srv = await serve(0), url = `http://127.0.0.1:${srv.address().port}/account.html`, state = join(tmp, 'ego-account.json');
  const egoCmd = process.env.CAPTURE_TIPS_EGO || 'ego-browser', space = `capture-tips account ${Date.now()}`;
  const prof = process.argv.indexOf('--profile'), pid = prof < 0 ? null : process.argv[prof + 1];
  const ego = code => new Promise(done => {
    let out = '', child;
    try { child = spawn(egoCmd, ['nodejs'], { stdio: ['pipe', 'pipe', 'pipe'] }); } catch { return done(null); }
    child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
    child.on('error', () => done(null)); child.on('close', () => done(out.match(/RESULT (\{.*\})/)?.[1] ?? null));
    child.stdin.end(code);
  });
  const round = (other, last) => ego(`const task = await taskSpace(${JSON.stringify(space)}); const page = task.page('p1');
const { checkAccount } = await import(${JSON.stringify(new URL('./account.mjs', import.meta.url).href)});
await page.goto(${JSON.stringify(url)});
${other ? "await page.evaluate(() => localStorage.setItem('eval-user', '시험 사용자 B')); await page.reload();" : ''}
const a = checkAccount(${JSON.stringify(state)}, await page.evaluate(() => document.querySelector('#who')?.innerText.trim() ?? null));
${last ? "await page.evaluate(() => localStorage.removeItem('eval-user')); await task.finish({ keep: [] });" : ''}
console.log('RESULT ' + JSON.stringify(a));`);
  const r1 = await round(false, false);
  if (!r1) console.log('selftest: ego account rounds skipped (ego-browser not reachable)');
  else {
    const r2 = JSON.parse(await round(true, true) ?? 'null');
    assert.ok(JSON.parse(r1).ok && r2 && !r2.ok && r2.message === '계정 바뀜: 시험 사용자 A → 시험 사용자 B', `account rounds: ${r1} / ${JSON.stringify(r2)}`);
    console.log('selftest: ego account rounds: 계정 바뀜 caught');
  }
  // #160 (and #145): at 1440 with mobile true a pointer sent to the button's own coordinates lands at ×zoom, in the iframe above it.
  // 127.0.0.1 because zoom is saved per host; without zoom the two cases are the same and the rule is not exercised (said below).
  const click = await ego(`const want = ${JSON.stringify(pid)}, profileId = want && (await profiles()).find(p => p.id === want || p.name === want)?.id;
const task = await taskSpace(${JSON.stringify(space + ' click')}, profileId ? { profileId } : undefined); const page = task.page('p1');
const url = ${JSON.stringify(url.replace('account', 'embed'))}, hits = {};
const size = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: true }; // scale 1 before measuring: a Retina screen doubles devicePixelRatio
await page.cdp('Emulation.setDeviceMetricsOverride', { ...size, mobile: false }); await page.goto(url);
const ZOOM = await page.evaluate(() => devicePixelRatio), fit = w => ({ width: ((w, ZOOM) => ${fitWidth})(w, ZOOM), height: Math.round(900 * ZOOM), deviceScaleFactor: 1 / ZOOM, mobile: false }), fix2 = fit(1440);
for (const [name, m, k] of [['mobile', size, ZOOM], ['mobileRaw', size, 1], ['fix2', fix2, 1]]) {
  await page.cdp('Emulation.setDeviceMetricsOverride', m); await page.goto(url);
  const c = await page.evaluate(() => { document.addEventListener('pointerdown', e => { window.__hit = e.target.id || e.target.tagName; }, { capture: true });
    const r = document.querySelector('#go').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(c.x / k, c.y / k, { label: 'press the button' });
  hits[name] = await page.evaluate(() => window.__hit ?? 'none');
}
// zoom-profile.md fix 2: with the device scale 1/zoom, CDP gives a picture of the asked size (page.screenshot a wider one, empty on the right).
const png = Buffer.from((await page.cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64');
hits.size = png.readUInt32BE(16) + 'x' + png.readUInt32BE(20);
hits.min = [];
for (const w of [768, 1024]) { await page.cdp('Emulation.setDeviceMetricsOverride', fit(w)); hits.min.push(await page.evaluate(w => matchMedia('(min-width: ' + w + 'px)').matches, w)); }
await task.finish({ keep: [] });
console.log('RESULT ' + JSON.stringify({ zoom: ZOOM, ...hits }));`);
  if (r1) {
    assert.ok(click, 'click round gave no result');
    const c = JSON.parse(click), zoomed = Math.abs(c.zoom - 1) > 0.01;
    assert.ok(c.mobile === 'go' && c.fix2 === 'go' && (!zoomed || c.mobileRaw !== 'go'), `click target: ${click}`);
    assert.equal(c.size, '1440x900', `fix 2 through CDP at zoom ${c.zoom}`);
    assert.deepEqual(c.min, [true, true], `min-width 768 and 1024 apply at zoom ${c.zoom}`);
    console.log(`selftest: ego click target: button hit at zoom ${c.zoom.toFixed(2)}${zoomed ? ', undivided missed it' : ' (no zoom: the divide rule was not exercised)'}`);
  }
  // #193 and #194, run from the documents' own code: frames keep coming while motion is measured, and the window picture cropped is what clip gives.
  const awake = doc('references/dynamic-content.md').match(/^  (for \(const end = .*)$/m)[1];
  const crop = doc('references/element-capture.md').match(/(const \[sx, sy\][\s\S]*?)console\.log\((`magick .*?`)\)/);
  const motion = await ego(`const task = await taskSpace(${JSON.stringify(space + ' motion')}), page = task.page('p1');
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
const last = async wait => { await page.goto(${JSON.stringify(url.replace('account', 'clean').replace('127.0.0.1', 'eval.localhost'))});
  await page.evaluate(() => { window.ts = []; const f = t => { ts.push(t); document.title = ts.length; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await wait(); return page.evaluate(() => ts.filter(t => t > ts.at(-1) - 1000).length); };
const idle = await last(() => new Promise(r => setTimeout(r, 5000))), awake = await last(async () => { ${awake}
});
await page.evaluate(() => { document.body.style.minHeight = '3000px'; scrollTo(0, 30); });
const clip = { x: 20, y: 40, width: 400, height: 200 }, shot = async o => (await page.cdp('Page.captureScreenshot', { format: 'png', ...o })).data;
const whole = await shot({}), part = await shot({ clip: { ...clip, scale: 1 } });
${crop[1]}
const fs = await import('node:fs'); fs.writeFileSync(${JSON.stringify(join(tmp, 'window.png'))}, Buffer.from(whole, 'base64')); fs.writeFileSync(${JSON.stringify(join(tmp, 'clip.png'))}, Buffer.from(part, 'base64'));
await task.finish({ keep: [] });
console.log('RESULT ' + JSON.stringify({ idle, awake, crop: ${crop[2]} }));`);
  if (r1) {
    assert.ok(motion, 'motion round gave no result');
    const m = JSON.parse(motion);
    assert.ok(m.awake >= 30, `#193 frames in the last second: ${motion}`);
    execFileSync('magick', m.crop.split(' ').slice(1).map(x => x.replace('/abs/', tmp + '/')));
    assert.deepEqual(bad(check(join(tmp, 'target.png'), { same: join(tmp, 'clip.png') })), [], '#194 cropped window = clip shot');
    console.log(`selftest: ego motion: ${m.idle} frames in the 5th second when left alone, ${m.awake} with the documented loop; cropped window = clip shot`);
  }
  srv.close();
  const pass = ['--profile', '--space'].flatMap(n => { const i = process.argv.indexOf(n); return i < 0 ? [] : [n, process.argv[i + 1]]; });
  const r = spawnSync('node', [join(EVALS, 'run-machine.mjs'), '--json', '--out', join(tmp, 'machine'), ...pass], { encoding: 'utf8', timeout: 300000 });
  if (r.status === 3) console.log(`selftest: ego part skipped: ${r.stdout.trim()}`);
  else {
    const s = JSON.parse(r.stdout);
    assert.ok(s.caught === s.total && !s.falsePositives.length && !s.overMasked.length, `machine evals ${s.caught}/${s.total}: ${r.stderr}`);
    console.log(`selftest: machine evals ${s.caught}/${s.total}, clean 0, over-masked 0`);
  }
}
console.log('selftest: ok');
