#!/usr/bin/env node
// Self-check for check.mjs. Usage: node scripts/selftest.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from './check.mjs';
import { assert1 } from './eval-score.mjs';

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

// placeholder-label: only the input and textarea with no label for, wrapping label, aria-label or aria-labelledby
const form = check(fx('bad-form.html'));
assert.deepEqual(form.map(p => p[0] + ' ' + p[1].split(' ')[0]), ['placeholder-label input#email', 'placeholder-label textarea'], JSON.stringify(form));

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

// eval-score: machine layer without a browser catches the four check items (skipped in a snapshot without evals/)
const EXPECTED = join(HERE, '..', 'evals', 'expected.json'), hasEvals = existsSync(EXPECTED);
if (hasEvals) {
  const ev = spawnSync('node', [join(HERE, 'eval-score.mjs'), '--no-capture'], { encoding: 'utf8' });
  assert.equal(ev.status, 1);
  assert.match(ev.stdout, /machine layer: 4\/8, false positives on clean.html 0/);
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
assert.equal(ok({ kind: 'check', glob: 'mockup-*/A.html' }), true);
assert.equal(ok({ kind: 'check', glob: 'mockup-*/A.html', states: ['default', 'loading'] }), false); // states the brief asks for
assert.equal(ok({ kind: 'check', rule: 'placeholder-label', glob: 'mockup-*/[A-Z].html' }), false);
assert.equal(ok({ kind: 'absent', glob: '**/*.html' }), false);
assert.equal(ok({ kind: 'exists', glob: 'question.md' }), false);
assert.equal(ok({ id: 'J1', kind: 'judge' }), true);
assert.equal(ok({ id: 'J2', kind: 'judge' }), false);
assert.equal(ok({ kind: 'capture', glob: 'mockup-*/shots/*/metrics.json' }), false);
rmSync(run, { recursive: true, force: true });

console.log('selftest ok');
