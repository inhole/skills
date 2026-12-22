#!/usr/bin/env node
// Self-check for check.mjs. Usage: node scripts/selftest.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from './check.mjs';
import { assert1, calibrationFails, compare, countDefaults } from './eval-score.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const fx = f => readFileSync(join(HERE, 'fixtures', f), 'utf8');
const rules = probs => probs.map(p => p[0]);

// good: :root tokens (inside @media, :root[attr] right after :root, :root.class, `html, :root`), strings and tan(), ID selector #bad, url(#id), var(--text-white), comments, #anchor,
// <a href> to a site, data-state written as text, currentColor all pass
assert.deepEqual(check(fx('good.html')), []);

// external: <link>, @import, url(), <img src> each caught
const ext = check(fx('bad-external.html'));
assert.deepEqual(rules(ext), ['external', 'external', 'external', 'external'], JSON.stringify(ext));

// colour: hex and rgba() in CSS, style="" and SVG fill each caught; :root ones not
const col = check(fx('bad-colour.html'));
assert.deepEqual(col.map(p => p[1].split(' ')[0]).sort(), ['#333', '#e00', '#fafafa', 'rgba('].sort(), JSON.stringify(col));

// inline: local stylesheet/script (also rel="preload stylesheet"); colour: `:root .card` and plain `html` rules, colour name, color(); external: 2nd srcset entry
const inl = check(fx('bad-inline.html'));
assert.deepEqual(inl.map(p => p[0] + ' ' + p[1].split(' ')[0]).sort(),
  ['colour #222', 'colour #333', 'colour color(', 'colour white', 'external https://cdn.example.com/b.png', 'inline ./tokens.css', 'inline app.js', 'inline more.css'], JSON.stringify(inl));

// state, tokens, doctype, viewport (and var(--x) with no definition at all)
const st = check(fx('bad-state.html'));
assert.deepEqual(rules(st).sort(), ['doctype', 'state', 'state', 'token-undefined', 'tokens', 'viewport'], JSON.stringify(st));
assert.deepEqual(check(fx('bad-state.html'), ['default']).filter(p => p[0] === 'state'), []);

// token-undefined (not var() with a fallback, not a token defined on a class), type-scale (a var() counted as its :root value; inline sizes with no trailing ; each count), vh and dvh (not vw)
const tok = check(fx('bad-tokens.html'));
assert.deepEqual(tok.map(p => p[0] + ' ' + p[1].split(' ')[0]), ['token-undefined var(--line)', 'type-scale 9', 'vh 100vh', 'vh 50dvh'], JSON.stringify(tok));

// placeholder-label: only the input, textarea and search field with no label for, wrapping label, aria-label or aria-labelledby; not type="hidden"
const form = check(fx('bad-form.html'));
assert.deepEqual(form.map(p => p[0] + ' ' + p[1].split(' ')[0]), ['placeholder-label input#email', 'placeholder-label textarea', 'placeholder-label input'], JSON.stringify(form));
assert.match(form[2][1], /search field needs aria-label/);
assert.deepEqual(check('<!doctype html><meta name="viewport"><style>:root{--a:1px}</style><main data-state="default empty error"><form role="search"><input placeholder="검색"></form></main>').map(p => p[1].split('(')[1]), ['a search field needs aria-label="…" or a <label>)']);

// landing (#149): empty image box, data table, state cards glued into <main> each caught; SVG, a CSS drawing with role="img" and a separate state panel pass
const LP = (body, after = '') => `<!doctype html><html data-kind="landing"><meta name="viewport"><style>:root{--a:1px}</style><main data-state="default">${body}</main>${after}</html>`;
const panel = '<section data-state-panel aria-label="상태"><div data-state="empty">없음</div><div data-state="error">실패</div></section>';
assert.deepEqual(check(LP('<div class="hero-visual"><svg viewBox="0 0 4 3"></svg></div><div class="photo" role="img" aria-label="공부방 그림"></div><div class="spacer"></div>', panel)), []);
assert.deepEqual(rules(check(LP('<div class="hero-img"></div><figure></figure><span class="thumb_a"> </span><table id="t"></table>', panel))), ['empty-image', 'empty-image', 'empty-image', 'landing-table']);
assert.deepEqual(rules(check(LP('<p>본문</p><div data-state="empty error">상태</div>'))), ['state-panel']);
assert.deepEqual(rules(check(LP('<section data-state-panel><div data-state="empty error">상태</div></section>'))), ['state-panel']); // a panel inside <main> is still glued to the body
assert.deepEqual(check(fx('good.html')).filter(p => /^(?:empty-image|landing-table|state-panel)$/.test(p[0])), []); // not a landing: nothing of these
// original (#146): a copy of an existing design with 9 sizes warns on type-scale instead of failing; other rules still fail
const orig = fx('bad-tokens.html').replace('<html lang="ko">', '<html lang="ko" data-kind="original">'), warns = [];
assert.deepEqual(rules(check(orig, undefined, warns)), ['token-undefined', 'vh', 'vh']);
assert.deepEqual(rules(warns), ['type-scale']);

// CLI: exit codes and summary line
const cli = (...a) => spawnSync('node', [join(HERE, 'check.mjs'), ...a], { encoding: 'utf8' });
assert.equal(cli(join(HERE, 'fixtures', 'good.html')).status, 0);
const dir = cli(join(HERE, 'fixtures'));
assert.equal(dir.status, 1);
assert.match(dir.stdout, /checked 7, failed 6/);
assert.equal(cli().status, 2);
assert.equal(cli(join(HERE, 'fixtures', 'nope.html')).status, 2);
assert.equal(cli(join(HERE, 'fixtures'), '--states').status, 2);
assert.equal(cli(join(HERE, 'fixtures', 'bad-state.html'), '--states', 'default', ).status, 1);
const tmp = mkdtempSync(join(tmpdir(), 'dm-check-')), of = join(tmp, 'orig.html');
writeFileSync(of, fx('good.html').replace(/<html\b/, '<html data-kind="original"').replace('</style>', 'h1{font-size:31px}h2{font-size:29px}h3{font-size:27px}h4{font-size:25px}h5{font-size:23px}h6{font-size:21px}p{font-size:19px}</style>'));
const oc = cli(of);
assert.equal(oc.status, 0, oc.stdout); assert.match(oc.stdout, /: warn: type-scale: /);
writeFileSync(of, readFileSync(of, 'utf8').replace(' data-kind="original"', ''));
assert.equal(cli(of).status, 1); // the same page without the marker fails
rmSync(tmp, { recursive: true, force: true });

// eval-score: machine layer without a browser catches the four check items (skipped in a snapshot without evals/)
const EXPECTED = join(HERE, '..', 'evals', 'expected.json'), hasEvals = existsSync(EXPECTED);
if (hasEvals) {
  const ev = spawnSync('node', [join(HERE, 'eval-score.mjs'), '--no-capture'], { encoding: 'utf8' });
  assert.equal(ev.status, 1);
  assert.match(ev.stdout, /machine layer: 7\/11, false positives on clean.html 0/);
  assert.equal(spawnSync('node', [join(HERE, 'eval-score.mjs'), '--no-capture', '--gate', 'contrast,form'], { encoding: 'utf8' }).status, 2);
}
// agent-layer assertions on a tiny run folder
const run = mkdtempSync(join(tmpdir(), 'dm-selftest-')), m = join(run, 'mockup-x');
mkdirSync(m); writeFileSync(join(m, 'A.html'), fx('good.html')); writeFileSync(join(m, 'B.html'), fx('bad-form.html')); writeFileSync(join(m, 'brief.md'), '## 1\n- 자리: 강좌 상세의 새 탭\n');
writeFileSync(join(m, 'handoff.md'), '# 기준\n| 로딩 | 표 자리 skeleton 5행 |\n- 남은 자리: 1\n');
writeFileSync(join(run, 'judge.json'), JSON.stringify({ J1: { pass: true, why: 'ok' } }));
const ok = a => assert1(a, run).pass;
assert.equal(ok({ kind: 'count', glob: 'mockup-*/[A-Z].html', n: 2 }), true);
assert.equal(ok({ kind: 'contains', glob: 'mockup-*/brief.md', pattern: '자리' }), true);
assert.equal(ok({ kind: 'contains', glob: 'mockup-*/nope.md', pattern: '자리' }), false); // no file = fail
if (hasEvals) { // the B2 place assertion from expected.json (skipped in a snapshot without evals/)
  const place = JSON.parse(readFileSync(EXPECTED, 'utf8')).briefs['B2-tab.md'].assertions.find(a => a.id === 'B2-place-handoff');
  assert.equal(ok({ ...place, glob: 'mockup-*/brief.md' }), true);    // `- 자리: …` line
  assert.equal(ok(place), false);                                      // 「표 자리」, 「남은 자리」 in the text do not count
}
if (hasEvals) { // handoff.md's template passes the round-2 handoff assertions; a handoff without those sections does not
  const all = Object.values(JSON.parse(readFileSync(EXPECTED, 'utf8')).briefs).flatMap(b => b.assertions);
  const ids = ['B1-h-after', 'B1-h-scope', 'B6-sample-list'], pick = id => all.find(a => a.id === id);
  const tpl = readFileSync(join(HERE, '..', 'references', 'handoff.md'), 'utf8').split('````')[1];
  writeFileSync(join(m, 'handoff.md'), tpl);
  for (const id of ids) assert.equal(ok(pick(id)), true, `template misses ${id}`);
  writeFileSync(join(m, 'handoff.md'), tpl.split('\n## 9.')[0].replace(/\n- <요구에 없어[^\n]*/, ''));
  for (const id of ids) assert.equal(ok(pick(id)), false, `${id} passes without its section`);
  // B6-policy-open: the refund rule under 정할 것, not in another section (the template's example is another domain on purpose)
  writeFileSync(join(m, 'handoff.md'), '## 8. 정할 것\n- 환불 금액 계산 규정(기간·비율) — 시안은 견본\n## 9. 견본\n');
  assert.equal(ok(pick('B6-policy-open')), true);
  writeFileSync(join(m, 'handoff.md'), '## 8. 정할 것\n- 없음\n## 9. 견본\n- 환불 금액 계산 규정\n');
  assert.equal(ok(pick('B6-policy-open')), false);
  writeFileSync(join(m, 'handoff.md'), '# 기준\n| 로딩 | 표 자리 skeleton 5행 |\n- 남은 자리: 1\n');
  // the skill's own docs must not carry a brief's answer (expected.json leaks)
  const docs = ['SKILL.md', 'README.md', ...readdirSync(join(HERE, '..', 'references')).map(f => join('references', f))];
  const ex = JSON.parse(readFileSync(EXPECTED, 'utf8'));
  for (const f of docs) { const t = readFileSync(join(HERE, '..', f), 'utf8'); for (const w of ex.leaks.words) assert.ok(!t.includes(w), `${f} contains the eval answer 「${w}」`); }
  // every judge item has a known-answer case for yes and for no (directly or through same_as), and every case file exists
  const sameAs = ex.calibration.same_as ?? {};
  for (const a of all.filter(a => a.kind === 'judge')) {
    const cs = ex.calibration.cases.filter(c => c.for === (sameAs[a.id] ?? a.id));
    assert.ok(cs.some(c => c.pass) && cs.some(c => !c.pass), `judge ${a.id} needs a yes case and a no case`);
  }
  for (const c of ex.calibration.cases) for (const f of [...(c.shots ?? []), ...(c.texts ?? [])]) assert.ok(existsSync(join(HERE, '..', 'evals', 'judge-calibration', f)), f);
}
assert.equal(ok({ kind: 'check', glob: 'mockup-*/A.html' }), true);
assert.equal(ok({ kind: 'check', glob: 'mockup-*/A.html', states: ['default', 'loading'] }), false); // states the brief asks for
assert.equal(ok({ kind: 'check', rule: 'placeholder-label', glob: 'mockup-*/[A-Z].html' }), false);
assert.equal(ok({ kind: 'absent', glob: '**/*.html' }), false);
assert.equal(ok({ kind: 'exists', glob: 'question.md' }), false);
assert.equal(ok({ id: 'J1', kind: 'judge' }), true);
assert.equal(ok({ id: 'J2', kind: 'judge' }), false);
assert.equal(ok({ kind: 'capture', glob: 'mockup-*/shots/*/metrics.json' }), false);
// capture: every rendered variant needs its own metrics.json (stub LISTS: one gated list)
const LISTS = { contrast: v => v.contrast ?? [] }, cap = { kind: 'capture', glob: 'mockup-*/shots/[A-Z]/metrics.json' };
mkdirSync(join(m, 'shots', 'A'), { recursive: true }); writeFileSync(join(m, 'shots', 'A', 'metrics.json'), JSON.stringify({ viewports: [{ width: 1440 }] }));
assert.match(assert1(cap, run, LISTS, ['contrast']).why, /B\.html/);            // B rendered, not captured
mkdirSync(join(m, 'shots', 'B')); writeFileSync(join(m, 'shots', 'B', 'metrics.json'), JSON.stringify({ viewports: [{ width: 390, contrast: [{ selector: 'p' }] }] }));
assert.equal(assert1(cap, run, LISTS, ['contrast']).pass, false);                // captured, but B fails the gate
writeFileSync(join(m, 'shots', 'B', 'metrics.json'), JSON.stringify({ viewports: [{ width: 390 }] }));
assert.equal(assert1(cap, run, LISTS, ['contrast']).pass, true);
// defaults: machine-countable AI defaults, each once per variant
assert.deepEqual(countDefaults('<style>.e{text-transform:uppercase;letter-spacing:.12em}.h{background:linear-gradient(red,blue)}.m{font-family:ui-monospace,Menlo}</style><p>01 /</p><p>02 /</p><a>더 보기 →</a>'),
  ['eyebrow', 'numbering', 'arrow', 'gradient', 'monospace']);
assert.deepEqual(countDefaults('<style>.e{text-transform:uppercase;letter-spacing:0}.x{font-family:sans-serif}</style><p>01</p><p>→ 다음 단계 설명</p><!-- 01 / 02 → -->'), []);
for (const css of ['.l{font-family:"JetBrains Mono", monospace}', ':root{--mono:ui-monospace,Menlo,monospace} .l{font-family:var(--mono)}', '.l{font:12px/1.4 ui-monospace, monospace}'])
  assert.deepEqual(countDefaults(`<style>${css}</style>`), ['monospace'], css);
assert.deepEqual(countDefaults('<style>:root{--mono:Menlo,monospace;--body:sans-serif} .l{font-family:var(--body)} .k{font-size:13px}</style>'), []); // defined, not used
assert.equal(ok({ kind: 'defaults', glob: 'mockup-*/[A-Z].html', max: 0 }), true);
// calibration: an item with any wrong case is left out (and items marked same_as it); an item with no case, or no answers at all, is never scored
const cal = { briefs: { B: { assertions: ['J1', 'J3', 'J4', 'J5'].map(id => ({ id, kind: 'judge' })).concat({ id: 'S1', kind: 'count' }) } },
  calibration: { cases: [{ for: 'J1', pass: true }, { for: 'J1', pass: false }, { for: 'J3', pass: true }], same_as: { J4: 'J1' } } };
assert.deepEqual([...calibrationFails(cal, [{ for: 'J1', pass: true }, { for: 'J1', pass: true }, { for: 'J3', pass: true }])].sort(), ['J1', 'J4', 'J5']);
assert.deepEqual([...calibrationFails(cal, [{ for: 'J1', pass: true }, { for: 'J1', pass: false }])].sort(), ['J3', 'J5']); // missing answer = wrong
assert.deepEqual([...calibrationFails(cal, null)].sort(), ['J1', 'J3', 'J4', 'J5']);
// compare: per assertion marks across runs
const R = (...c) => ({ rows: c.map((caught, i) => ({ id: `a${i}`, fixture: 'B', caught })) });
assert.deepEqual(compare([R(true, true, false, true), R(true, true, false, false)], [R(false, true, false, true), R(false, true, false, true)]).map(t => t.mark),
  ['변별', '변별 못 함', '변별 못 함', '퇴보']);
rmSync(run, { recursive: true, force: true });

// capture steps in variants.md keep the fixes for #131 (free port + curl check), #132 (look at w390, repeat bands) and #133 (centred column margin)
const variants = readFileSync(join(HERE, '..', 'references', 'variants.md'), 'utf8');
assert.ok(!/http\.server\s+\d{2,5}\b/.test(variants) && /s\.bind\(\("127\.0\.0\.1", 0\)\)/.test(variants), '§3 picks a free port, not a fixed one');
assert.ok(/curl -s "http:\/\/127\.0\.0\.1:\$P\/A\.html" \| sed -n 2p/.test(variants), '§3 checks with curl that the server shows this folder');
assert.ok(/w390\.png`는 안마다 직접 본다/.test(variants) && /check-shot\.mjs" [^\n]*--bands/.test(variants), '§3 looks at w390 and checks repeated bands');
assert.ok(/가운데 좁은 단[^\n]*메모에/.test(variants), '§4 says what to do with an intended centred-column margin');
assert.ok(/data-kind="landing"/.test(variants) && /data-kind="original"/.test(variants) && /완성 사이트처럼 보이나/.test(variants), '§1 marks landing and original copies, §3 judges a landing as a finished site (#146, #149)');

console.log('selftest ok');
