#!/usr/bin/env node
// Compare two capture.mjs runs (before/after a UI change): per width, problem counts and problems that are new in "after".
// Usage: node metrics-diff.mjs <before/metrics.json> <after/metrics.json> [--json]
// Exit 1 when anything got worse (a count went up or a new problem appeared), so it doubles as a regression check;
// exit 1 with a "metrics-diff:" message on stderr when an input cannot be read.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// A file that is missing, not JSON or not a capture.mjs metrics.json stops with a message instead of a stack or silence.
const load = f => {
  let m;
  try { m = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { console.error(`metrics-diff: cannot read ${f}: ${e.message}`); process.exit(1); }
  if (!Array.isArray(m?.viewports)) { console.error(`metrics-diff: ${f} has no "viewports" list (expected capture.mjs metrics.json)`); process.exit(1); }
  return m;
};

// Each check: how to list a viewport's problems as stable keys (selectors move less than boxes).
const CHECKS = {
  contrast: v => v.contrast.map(c => `${c.fg} on ${c.bg} ${c.fontSize}px/${c.fontWeight} (${c.ratio}:1)`),
  contrastUnknown: v => v.contrastUnknown.map(c => c.selector),
  targets: v => v.targets.map(t => t.selector),
  pageOverflow: v => (v.overflow.page ? ['page scrolls sideways'] : []),
  overflowOffenders: v => v.overflow.offenders.map(o => o.selector),
  clipped: v => v.clipped.map(c => `${c.kind} ${c.selector}`),
  ariaDisabled: v => v.ariaDisabled.map(x => x.selector),
  brokenImages: v => v.brokenImages.map(x => x.src),
  align: v => (v.align ?? []).map(x => `${x.kind} ${x.selector}`),
  rowActions: v => (v.rowActions ?? []).map(x => x.selector),
  console: v => (v.console ?? []).map(c => `${c.type}: ${c.text}`),
  network: v => (v.network ?? []).map(n => `${n.status ?? n.failure} ${n.url}`),
  axe: v => (Array.isArray(v.axe) ? v.axe.map(x => `${x.id} (${x.nodes})`) : []),
  formFields: v => (v.formFields ?? []).map(x => `${x.kind} ${x.selector}`),
  pointerOnly: v => (v.pointerOnly ?? []).map(x => x.selector),
  focus: v => (v.focus?.items ?? []).map(x => `${x.kind} ${x.selector}`),
  textZoom: v => (v.textZoom?.clipped ?? []).map(c => `${c.kind} ${c.selector}`),
  textSpacing: v => (v.textSpacing?.clipped ?? []).map(c => `${c.kind} ${c.selector}`),
  cls: v => (v.cls?.score > 0.1 ? ['layout shift over 0.1'] : []),
};

export function diff(before, after) {
  const rows = [];
  for (const va of after.viewports) {
    const vb = before.viewports.find(v => v.width === va.width);
    for (const [name, list] of Object.entries(CHECKS)) {
      const now = list(va), was = vb ? list(vb) : [];
      const added = now.filter(k => !was.includes(k)), fixed = was.filter(k => !now.includes(k));
      rows.push({ width: va.width, check: name, before: vb ? was.length : null, after: now.length, added, fixed });
    }
    if (vb && va.targetsAdvisory > vb.targetsAdvisory) rows.push({ width: va.width, check: 'targetsAdvisory', before: vb.targetsAdvisory, after: va.targetsAdvisory, added: [], fixed: [] });
  }
  const worse = rows.some(r => r.added.length || (r.before !== null && r.after > r.before));
  return { worse, rows };
}

// Compare real paths: a symlinked skill folder (installed skills) or a path with spaces must still run the CLI.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [a, b] = process.argv.slice(2).filter(x => !x.startsWith('--'));
  if (!a || !b) { console.error('usage: node metrics-diff.mjs <before/metrics.json> <after/metrics.json> [--json]'); process.exit(2); }
  const r = diff(load(a), load(b));
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    const changed = r.rows.filter(x => x.added.length || x.fixed.length || x.before !== x.after);
    if (!changed.length) console.log('변화 없음 (no change)');
    for (const x of changed)
      console.log(`[${x.width}] ${x.check}: ${x.before ?? '-'} → ${x.after}${x.fixed.length ? ` | fixed: ${x.fixed.slice(0, 5).join('; ')}` : ''}${x.added.length ? ` | NEW: ${x.added.slice(0, 5).join('; ')}` : ''}`);
  }
  if (!process.argv.includes('--json')) console.log(r.worse ? 'worse: something new or more than before' : 'no regressions');
  process.exit(r.worse ? 1 : 0);
}
