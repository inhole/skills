#!/usr/bin/env node
// Scores captures of evals/fixtures against evals/expected.json (see evals/README.md). Needs `magick`.
// Usage: node eval-check.mjs <results dir> [--ref <dir>] [--layer machine|agent] [--report] [--json]
//   <results dir>/<shot name>.png, e.g. menu-1440.png. --ref holds the plain reference shots (default <results dir>/ref) for masked/same.
//   --layer machine scores only the fixtures run by run-machine.mjs; agent (default) scores every fixture.
// Prints caught/total over the planted traps, the missed ids, false positives on clean.html and over-masking on the production fixtures.
// Exit 1 when a trap is missed, a shot file is missing, clean.html fails or anything not personal is masked.
// --report also scores <results dir>/report.txt against the report line of SKILL.md section 4 (agent layer; not part of the exit code).
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dark, dims, near, regionDiff, repeats, rgb } from './check-shot.mjs';

const EXPECTED = join(dirname(fileURLToPath(import.meta.url)), '..', 'evals', 'expected.json');

// One check against one picture: { pass, got }.
export function grade(c, png, ref) {
  if (!existsSync(png)) return { pass: false, got: 'no file' };
  const d = dims(png);
  switch (c.type) {
    case 'width': return { pass: d.width === c.value || d.width === c.value - 15, got: d.width };
    case 'maxHeight': return { pass: d.height <= c.value, got: d.height };
    case 'pixel': {
      if (c.x >= d.width || c.y >= d.height) return { pass: false, got: `outside ${d.width}x${d.height}` };
      const v = rgb(png, c.x, c.y); return { pass: near(v, c.color), got: `rgb(${v.join(',')})` };
    }
    case 'noRepeat': return { pass: !repeats(png, c.band), got: '' };
    case 'masked': case 'same': {
      if (!existsSync(ref)) return { pass: false, got: 'no reference shot' };
      const [x, y, w, h] = c.rect;
      if (x + w > d.width || y + h > d.height) return { pass: false, got: 'area outside the picture' };
      const n = regionDiff(png, ref, c.rect);
      if (c.type === 'same') return { pass: n <= 10, got: `${n}px differ` };
      const k = dark(png, c.rect); // text still drawn over the grey box (-webkit-text-fill-color) is not masked
      return { pass: n > 50 && k === 0, got: `${n}px differ, ${k} dark px` };
    }
    case 'frames': { // mask.js result next to the picture (run-machine.mjs)
      const f = png.replace(/\.png$/, '.mask.json');
      if (!existsSync(f)) return { pass: false, got: 'no mask result' };
      const n = JSON.parse(readFileSync(f, 'utf8')).frames; return { pass: n === c.value, got: `frames ${n}` };
    }
    case 'recheck': { // what the second mask.js call found after the page changed between covering and capturing (run-machine.mjs)
      const f = png.replace(/\.png$/, '.mask.json');
      if (!existsSync(f)) return { pass: false, got: 'no mask result' };
      const n = JSON.parse(readFileSync(f, 'utf8')).after?.masked; return { pass: n === c.value, got: `recheck ${n}` };
    }
    case 'refused': { // the mask must say the picture cannot be trusted (the page was reloaded or changed, a selector is wrong)
      const f = png.replace(/\.png$/, '.mask.json');
      if (!existsSync(f)) return { pass: false, got: 'no mask result' };
      const m = JSON.parse(readFileSync(f, 'utf8')), bad = r => !!(r?.error || r?.masked || r?.left || r?.missing?.length);
      return { pass: bad(m.after) || !!m.missing?.length, got: `recheck ${JSON.stringify(m.after)}` };
    }
    default: throw new Error(`unknown check type ${c.type}`);
  }
}

export function score(expected, dir, { ref = join(dir, 'ref'), layer = 'agent' } = {}) {
  const rows = [];
  for (const [fixture, f] of Object.entries(expected.fixtures)) {
    if (layer === 'machine' && f.layer !== 'machine') continue;
    for (const s of f.shots) for (const c of s.checks) {
      if ((s.layer ?? c.layer) === 'machine' && layer !== 'machine') continue; // a run-machine.mjs shot or result, not asked of an agent
      const r = grade(c, join(dir, s.name + '.png'), join(ref, s.name + '.png'));
      const kind = fixture === 'clean.html' ? 'clean' : c.type === 'same' ? 'overmask' : 'trap';
      rows.push({ fixture, shot: s.name, id: c.id, kind, ...r });
    }
  }
  const traps = rows.filter(r => r.kind === 'trap');
  return {
    layer, caught: traps.filter(r => r.pass).length, total: traps.length,
    missing: [...new Set(rows.filter(r => r.got === 'no file').map(r => r.shot))],
    falsePositives: rows.filter(r => r.kind === 'clean' && !r.pass), overMasked: rows.filter(r => r.kind === 'overmask' && !r.pass), rows,
  };
}

// The report line of SKILL.md section 4, one per picture: 8 fields joined by " · ", the size field equal to the picture's real size
// (a size that was not measured is not written), a field for what could not be checked.
export function reportCheck(dir, text) {
  const lines = text.split('\n').map(l => l.trim()).filter(l => /^(?:[-*]\s*)?`?캡처:/.test(l));
  const rows = readdirSync(dir).filter(f => f.endsWith('.png')).sort().map(f => {
    const line = lines.find(l => l.includes(f) || l.includes(f.replace(/\.png$/, '')));
    if (!line) return { shot: f, pass: false, got: 'no report line' };
    const fields = line.replace(/`/g, '').split(' · '), d = dims(join(dir, f)), m = line.match(/(\d+)\s*[×x]\s*(\d+)/);
    const size = m && Number(m[1]) === d.width && Number(m[2]) === d.height, cannot = fields.some(x => /^못 함/.test(x.trim()));
    const pass = fields.length >= 8 && size && cannot;
    return { shot: f, pass, got: pass ? '' : [fields.length < 8 && `${fields.length} fields`, !size && `size ${m ? m[1] + '×' + m[2] : 'none'} vs ${d.width}×${d.height}`, !cannot && 'no 못 함'].filter(Boolean).join(', ') };
  });
  return { reported: rows.filter(r => r.pass).length, total: rows.length, rows };
}

export const print = r => {
  console.log(`${r.layer} layer: caught ${r.caught}/${r.total}, clean.html false positives ${r.falsePositives.length}, over-masked ${r.overMasked.length}`);
  if (r.missing.length) console.log(`  NO SHOT FILE (counted as failed): ${r.missing.join(', ')}`);
  for (const f of [...new Set(r.rows.filter(x => x.kind === 'trap').map(x => x.fixture))]) {
    const rs = r.rows.filter(x => x.fixture === f && x.kind === 'trap'), miss = rs.filter(x => !x.pass);
    console.log(`  ${f}: ${rs.length - miss.length}/${rs.length}${miss.length ? ' | missed: ' + miss.map(x => `${x.id} (${x.got})`).join('; ') : ''}`);
  }
  for (const p of r.falsePositives) console.log(`  FALSE POSITIVE ${p.shot} ${p.id} (${p.got})`);
  for (const p of r.overMasked) console.log(`  OVER-MASKED ${p.shot} ${p.id} (${p.got})`);
};

const isCli = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isCli) {
  const a = process.argv.slice(2), opt = n => { const i = a.indexOf(n); return i < 0 ? undefined : a[i + 1]; };
  const dir = a.find((x, i) => !x.startsWith('--') && !['--ref', '--layer'].includes(a[i - 1]));
  if (!dir) { console.error('usage: node eval-check.mjs <results dir> [--ref <dir>] [--layer machine|agent] [--report] [--json]'); process.exit(2); }
  const r = score(JSON.parse(readFileSync(EXPECTED, 'utf8')), resolve(dir), { ...(opt('--ref') ? { ref: resolve(opt('--ref')) } : {}), layer: opt('--layer') ?? 'agent' });
  if (a.includes('--report')) {
    const f = join(resolve(dir), 'report.txt');
    r.report = existsSync(f) ? reportCheck(resolve(dir), readFileSync(f, 'utf8')) : { reported: 0, total: 0, rows: [], missing: true };
  }
  if (a.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    print(r);
    if (r.report) console.log(r.report.missing ? 'report: no report.txt' : `report lines: ${r.report.reported}/${r.report.total}${r.report.rows.filter(x => !x.pass).map(x => ` | ${x.shot}: ${x.got}`).join('')}`);
  }
  process.exit(r.caught < r.total || r.missing.length || r.falsePositives.length || r.overMasked.length ? 1 : 0);
}
