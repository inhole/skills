#!/usr/bin/env node
// Machine layer: captures the `layer: machine` fixtures in ego-browser with the in-page steps one version of the skill gives,
// then scores them with scripts/eval-check.mjs. See README.md.
// Usage: node evals/run-machine.mjs [--skill <browser-capture-tips folder>] [--out <dir>] [--no-wait] [--profile <ego profile id or name>] [--space <task space name>] [--host eval.localhost] [--json]
//        node evals/run-machine.mjs --reference-only --out <dir>    plain shots only (for scoring an agent-layer run)
// What the version gives is read from its folder: scripts/ready.js, scripts/freeze.js and scripts/mask.js when they exist;
// otherwise the animation wait in SKILL.md section 1 (the only in-page step of c9e9c7c and before), used only after opening a layer.
// Waiting for the opened element (waitForSelector) is done when that SKILL.md has it.
// Every version gets the same frame: width by emulation, the same clicks, the long-page height of SKILL.md section 3 (app shell).
// A shot with `once` runs the ready step only before the window is enlarged (a lazy image below must already be loaded).
// --no-wait skips the ready step (to show that freezing CSS alone does not stop JS animations).
// Exit: as eval-check.mjs; 3 when ego-browser is not reachable.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { print, score } from '../scripts/eval-check.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const a = process.argv.slice(2), opt = n => { const i = a.indexOf(n); return i < 0 ? undefined : a[i + 1]; };
const skill = resolve(opt('--skill') ?? join(HERE, '..'));
const out = resolve(opt('--out') ?? mkdtempSync(join(tmpdir(), 'capture-tips-eval-')));
const refOnly = a.includes('--reference-only');
const expected = JSON.parse(readFileSync(join(HERE, 'expected.json'), 'utf8'));
const read = f => (existsSync(join(skill, f)) ? readFileSync(join(skill, f), 'utf8') : null);
const strip = s => s && s.replace(/^\s*\/\/.*$/gm, '').trim(); // comments before the function expression
const md = read('SKILL.md') ?? '';
const version = refOnly ? {} : {
  ready: a.includes('--no-wait') ? null : strip(read('scripts/ready.js')),
  oldWait: a.includes('--no-wait') || read('scripts/ready.js') ? null : md.match(/waitForFunction\((\(sel\) => \{[\s\S]*?\n\}), SEL/)?.[1] ?? null,
  // Waits for the opened element only when that version's SKILL.md tells the reader to (c9e9c7c section 1 did, 945a5e7 dropped it).
  waitOpen: !a.includes('--no-wait') && /waitForSelector\(/.test(md),
  freeze: strip(read('scripts/freeze.js')),
  mask: strip(read('scripts/mask.js')),
  // Waits for the columns to cover only when that version's masking.md tells the reader to.
  waitMask: /waitForSelector\(s,/.test(read('references/masking.md') ?? ''),
};
const fixtures = Object.entries(expected.fixtures).filter(([, f]) => f.layer === 'machine');

const server = await serve(0);
// Not 127.0.0.1: browser zoom is saved per host, and that one is often zoomed in a profile used for local work.
const base = `http://${opt('--host') ?? 'eval.localhost'}:${server.address().port}/`;
mkdirSync(join(out, 'ref'), { recursive: true });
const cfg = { base, out, version, profile: opt('--profile') ?? null, space: opt('--space') ?? `capture-tips eval ${Date.now()}`,
  jobs: [
    ...fixtures.flatMap(([n, f]) => f.shots.filter(s => s.checks.some(c => c.type === 'masked' || c.type === 'same')).map(s => ({ ...s, fixture: n, ref: true, maskWait: f.maskWait }))),
    ...(refOnly ? [] : fixtures.flatMap(([n, f]) => f.shots.map(s => ({ ...s, fixture: n, actions: f.actions ?? [], open: f.open, mask: f.production ? s.maskSelectors ?? f.maskSelectors : null, keep: f.maskKeep ?? [], maskWait: s.maskSelectors ? [] : f.maskWait ?? f.maskSelectors })))),
  ] };

// Runs inside `ego-browser nodejs`. The result goes to a file (ego prints console output on stderr and may cut long lines).
const EGO = String.raw`
const C = __CFG__;
const fs = await import('node:fs');
const V = C.version, log = [];
let profileId;
if (C.profile) {
  profileId = (await profiles()).find(p => p.id === C.profile || p.name === C.profile)?.id;
  if (!profileId) { fs.writeFileSync(C.out + '/run.json', JSON.stringify({ ok: false, error: 'profile not found: ' + C.profile, log })); process.exit(0); }
}
const task = await taskSpace(C.space, profileId ? { profileId } : undefined);
const page = task.page('p1');
// A timed-out shot is taken again as in references/long-capture.md (shoot): tab forward, a near-invisible dot repainted every 30 ms (a still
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
const shellHeight = () => page.evaluate(() => {
  let max = document.documentElement.scrollHeight;
  for (const el of document.querySelectorAll('*')) {
    if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY) || el.scrollHeight <= el.clientHeight) continue;
    el.scrollTop = 0;
    max = Math.max(max, el.scrollHeight + el.getBoundingClientRect().top + scrollY);
  }
  return Math.ceil(max);
});
const ready = async (j, r) => {
  const t0 = Date.now();
  if (j.open && V.waitOpen) await page.waitForSelector(j.open, { timeout: 5000 }).catch(() => { r.notReady = ['no ' + j.open]; });
  if (V.ready) {
    await page.evaluate('window.__captureReady = ' + V.ready);
    await page.waitForFunction(() => window.__captureReady().ready, undefined, { timeout: 10000 })
      .catch(async () => { r.notReady = (await page.evaluate(() => window.__captureReady())).waiting; });
  } else if (V.oldWait && j.open) {
    await page.waitForFunction(eval('(' + V.oldWait + ')'), j.open, { timeout: 5000 }).catch(() => { r.notReady = ['old wait timed out']; });
  }
  r.waitedMs = (r.waitedMs ?? 0) + Date.now() - t0;
};
try {
  for (const j of C.jobs) {
    const r = { shot: j.name, ref: !!j.ref, rechecked: j.checks.some(c => ['recheck', 'refused'].includes(c.type)) };
    const mobile = j.width <= 480, fit = h => page.cdp('Emulation.setDeviceMetricsOverride', { width: j.width, height: h, deviceScaleFactor: 1, mobile });
    await fit(j.height);
    const freeze = !j.ref && V.freeze;
    await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: freeze ? 'reduce' : 'no-preference' }] });
    await page.cdp('Emulation.setScrollbarsHidden', { hidden: !!freeze }).catch(() => {});
    await page.goto(C.base + j.fixture, { waitUntil: 'load', timeout: 30000 });
    if (j.ref) for (const s of j.maskWait ?? []) await page.waitForSelector(s, { timeout: 5000 });
    if (j.ref) await page.waitForFunction(() => document.fonts.status === 'loaded' && ![...document.images].some(i => !i.complete), undefined, { timeout: 10000 }).catch(() => {});
    else {
      if (freeze) await page.evaluate('(' + V.freeze + ')()');
      for (const act of j.actions) if (act.click) await page.evaluate(sel => document.querySelector(sel).click(), act.click);
      await ready(j, r);
      if (j.full) { await fit(await shellHeight()); if (!j.once) await ready(j, r); }
      if (j.mask && V.waitMask) for (const s of j.maskWait) await page.waitForSelector(s, { timeout: 5000 });
      if (j.mask && V.mask) r.mask = await page.evaluate('(' + V.mask + ')(' + JSON.stringify(j.mask) + ',' + JSON.stringify(j.keep) + ')');
      if (j.late) await page.evaluate(j.late);
      if (j.reload) await page.reload();
    }
    const path = C.out + (j.ref ? '/ref/' : '/') + j.name + '.png';
    await shoot(() => page.screenshot({ path }));
    if (r.mask) { r.maskAfter = await page.evaluate('(' + V.mask + ')()').catch(e => ({ error: String(e?.message ?? e).split('\\n')[0] })); fs.writeFileSync(C.out + '/' + j.name + '.mask.json', JSON.stringify({ ...r.mask, after: r.maskAfter })); }
    log.push(r);
  }
  await page.cdp('Emulation.clearDeviceMetricsOverride').catch(() => {});
  await page.cdp('Emulation.setEmulatedMedia', { features: [] }).catch(() => {});
  await task.finish({ keep: [] });
  fs.writeFileSync(C.out + '/run.json', JSON.stringify({ ok: true, log }, null, 2));
} catch (e) {
  fs.writeFileSync(C.out + '/run.json', JSON.stringify({ ok: false, error: String(e?.message ?? e).split('\n')[0], log }, null, 2));
  await task.finish({ keep: [] }).catch(() => {});
}
`.replace('__CFG__', () => JSON.stringify(cfg));

rmSync(join(out, 'run.json'), { force: true });
const r = await new Promise(done => {
  let child, err = '';
  try { child = spawn(process.env.CAPTURE_TIPS_EGO || 'ego-browser', ['nodejs'], { stdio: ['pipe', 'ignore', 'pipe'] }); } catch (e) { return done({ spawnError: e }); }
  child.stderr.on('data', d => { err += d; });
  child.on('error', e => done({ spawnError: e }));
  child.on('close', code => done({ code, err }));
  child.stdin.end(EGO);
});
server.close();
if (r.spawnError || !existsSync(join(out, 'run.json'))) { console.log(`run-machine: ego-browser did not run (${r.spawnError?.code ?? r.err?.trim().split('\n').slice(-2).join(' | ')})`); process.exit(3); }
const run = JSON.parse(readFileSync(join(out, 'run.json'), 'utf8'));
if (!run.ok) console.error(`run-machine: stopped: ${run.error}`);
for (const l of run.log.filter(l => !l.ref)) console.error(`  ${l.shot}: waited ${l.waitedMs ?? 0}ms${l.notReady ? ' NOT READY ' + l.notReady.join(', ') : ''}${l.mask ? ` | masked ${l.mask.masked}, after shot masked ${l.maskAfter?.masked} left ${l.maskAfter?.left}` : ''}`);
// The check after the shot must find nothing new to cover (SKILL.md section 6). A shot with a `recheck` or `refused` check changes the page after covering on purpose, so it is scored by that instead.
const leaks = run.log.filter(l => l.maskAfter && !l.rechecked && (l.maskAfter.error || l.maskAfter.masked || l.maskAfter.left || l.maskAfter.missing?.length));
for (const l of leaks) console.log(`  MASK LEAK ${l.shot}: after the shot ${l.maskAfter.error ?? `${l.maskAfter.masked} newly covered, ${l.maskAfter.left} left, not found ${l.maskAfter.missing?.join(' ') || '-'}`}`);
console.error(`shots: ${out}`);
if (refOnly) process.exit(run.ok ? 0 : 1);
const s = score(expected, out, { layer: 'machine' });
if (a.includes('--json')) console.log(JSON.stringify(s, null, 2)); else print(s);
process.exit(s.caught < s.total || s.missing.length || s.falsePositives.length || s.overMasked.length || leaks.length ? 1 : 0);
