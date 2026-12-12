#!/usr/bin/env node
// Self-check for check.mjs. Usage: node scripts/selftest.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from './check.mjs';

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

// state, tokens, doctype, viewport
const st = check(fx('bad-state.html'));
assert.deepEqual(rules(st).sort(), ['doctype', 'state', 'state', 'tokens', 'viewport'], JSON.stringify(st));
assert.deepEqual(check(fx('bad-state.html'), ['default']).filter(p => p[0] === 'state'), []);

// CLI: exit codes and summary line
const cli = (...a) => spawnSync('node', [join(HERE, 'check.mjs'), ...a], { encoding: 'utf8' });
assert.equal(cli(join(HERE, 'fixtures', 'good.html')).status, 0);
const dir = cli(join(HERE, 'fixtures'));
assert.equal(dir.status, 1);
assert.match(dir.stdout, /checked 5, failed 4/);
assert.equal(cli().status, 2);
assert.equal(cli(join(HERE, 'fixtures', 'nope.html')).status, 2);
assert.equal(cli(join(HERE, 'fixtures'), '--states').status, 2);
assert.equal(cli(join(HERE, 'fixtures', 'bad-state.html'), '--states', 'default', ).status, 1);

console.log('selftest ok');
