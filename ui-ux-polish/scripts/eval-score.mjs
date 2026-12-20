#!/usr/bin/env node
// Score ui-ux-polish against screens with planted defects (evals/fixtures, answers in evals/expected.json). See evals/README.md.
// Machine layer (capture.mjs only):
//   node eval-score.mjs [--scripts <dir with capture.mjs>] [--out <dir>] [--json]
//     serves evals/fixtures on 127.0.0.1, runs capture.mjs --reflow on each fixture, scores the items that have `metric`.
//     A fixture's `capture` in expected.json lists extra runs: each entry is a list of flags (paths relative to evals/). All runs' viewports
//     are scored together; extra runs are kept in <out>/<fixture>/run<n>/.
//     --scripts points at another copy of the scripts (an older version) to compare; it is given the same flags.
//   node eval-score.mjs --metrics <dir> [--json]   scores <dir>/<fixture>/metrics.json from an earlier run, no browser.
// Agent layer (a full review per fixture):
//   node eval-score.mjs --serve [port]              serves evals/fixtures on 127.0.0.1 until stopped (for the reviews).
//   node eval-score.mjs --findings <dir> [--json]   scores <dir>/<fixture>.json (report.mjs findings.json) against every item.
// Exit 1: a fixture without its metrics.json or findings file, a machine-layer item missed, or anything reported on clean.html
// (agent layer: any finding there whose verdict is not false-positive).
// Exit 3: ego-browser not reachable (machine layer). Exit 2: usage.
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVALS = join(HERE, '..', 'evals');

// Where each metric keeps its items in a metrics.json viewport (every item has a selector; some a kind).
export const LISTS = {
  contrast: v => (v.contrast ?? []).flatMap(c => c.samples ?? []),
  targets: v => v.targets ?? [],
  clipped: v => v.clipped ?? [],
  overflow: v => v.overflow?.offenders ?? [],
  align: v => v.align ?? [],
  rowActions: v => v.rowActions ?? [],
  formFields: v => v.formFields ?? [],
  pointerOnly: v => v.pointerOnly ?? [],
  focus: v => v.focus?.items ?? [],
  textZoom: v => v.textZoom?.clipped ?? [],
  textSpacing: v => v.textSpacing?.clipped ?? [],
  cls: v => (v.cls?.score > 0.1 ? (v.cls.sources.length ? v.cls.sources : [{ selector: 'page' }]) : []),
  names: v => v.names ?? [],
  failure: v => (v.failure ?? []).flatMap(f => f.issues ?? []),
  unchecked: v => (v.unchecked ?? []).map(u => ({ kind: u.check, selector: '' })), // not a defect: a check that could not run
};
const NOT_DEFECTS = new Set(['unchecked']); // never a false positive on clean.html (axe missing is listed on every screen)

// `#pw` must not match `#pw2`: the key may not be followed by a name character.
export const has = (hay, key) => new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w-])').test(hay);
// Latin words: whole word from the start, then an optional English ending or unit (focusable, handlers, aria-labels, 320px), so
// "tab" is still not found in "table".
export const mentions = (text, w) => (/^[\x00-\x7f]+$/.test(w)
  ? new RegExp('(?<![a-z0-9])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:s|es|ed|ing|able|px)?(?![a-z0-9])', 'i').test(text)
  : text.toLowerCase().includes(w.toLowerCase()));
const hit = (d, item) => (!d.kind || item.kind === d.kind) && (!d.selector || has(item.selector ?? '', d.selector));

// metrics: { 'table-amounts.html': metrics.json object | null }. Items without `metric` are agent-only and not scored here.
export function scoreMetrics(expected, metrics) {
  const rows = [], falsePositives = [];
  for (const [fixture, { defects }] of Object.entries(expected.fixtures)) {
    const m = metrics[fixture], vps = m?.viewports ?? [];
    if (!defects.length) {
      for (const v of vps) for (const [metric, list] of Object.entries(LISTS)) if (!NOT_DEFECTS.has(metric)) for (const item of list(v)) falsePositives.push({ fixture, width: v.width, metric, kind: item.kind, selector: item.selector });
      continue;
    }
    for (const d of defects.filter(d => d.metric)) {
      const widths = vps.filter(v => LISTS[d.metric](v).some(item => hit(d, item))).map(v => v.width);
      rows.push({ fixture, id: d.id, type: d.type, metric: d.metric, selector: d.selector, caught: widths.length > 0, widths, captured: !!m });
    }
  }
  const caught = rows.filter(r => r.caught).length, missing = Object.keys(expected.fixtures).filter(f => !metrics[f]);
  return { layer: 'machine', caught, total: rows.length, recall: rows.length ? caught / rows.length : 1, missing, falsePositives, rows };
}

// findings: { 'table-amounts.html': findings.json object | null }. A finding counts unless its verdict is false-positive.
// A finding can catch an item when one of the item's keys (`agentMatch`, else `selector`) is in the finding's selector, location, problem,
// rule or type, and, when the item has `mustMention`, one of those words is in its problem, rule or type (a #signup finding about
// method="get" is not the "submit wipes the form" item). Latin words match whole words ("tab" is not in "table"); others as substrings.
// The fix is not read: "use POST and keep the fields" is advice, not what the finding saw. Items with `agent: false` are machine-only. Pairs are chosen as a maximum
// matching (one finding per item), trying findings whose `selector` field holds the key first, so a finding that names two elements
// cannot take an item another finding was needed for.
export function scoreFindings(expected, findings) {
  const rows = [], falsePositives = [], unplanned = [];
  const hay = f => [f.selector, f.location, f.problem, f.rule, f.type].filter(Boolean).join(' ');
  const said = f => [f.problem, f.rule, f.type].filter(Boolean).join(' ');
  const scored = Object.entries(expected.fixtures).filter(([, { defects }]) => !defects.length || defects.some(d => d.agent !== false));
  for (const [fixture, { defects: all }] of scored) {
    const list = (findings[fixture]?.findings ?? []).filter(f => f.verdict !== 'false-positive');
    if (!all.length) { falsePositives.push(...list.map(f => ({ fixture, id: f.id, problem: f.problem }))); continue; }
    const defects = all.filter(d => d.agent !== false);
    // Candidate findings per item, those naming the key in `selector` first.
    const cands = defects.map(d => {
      const keys = (d.agentMatch ?? [d.selector]).filter(Boolean);
      const ok = list.filter(f => keys.some(k => has(hay(f), k)) && (!d.mustMention || d.mustMention.some(w => mentions(said(f), w))));
      return [...ok.filter(f => keys.some(k => has(f.selector ?? '', k))), ...ok.filter(f => !keys.some(k => has(f.selector ?? '', k)))];
    });
    const owner = new Map(); // finding → item index (augmenting paths: Kuhn's algorithm)
    const tryItem = (i, seen) => {
      for (const f of cands[i]) {
        if (seen.has(f)) continue; seen.add(f);
        if (!owner.has(f) || tryItem(owner.get(f), seen)) { owner.set(f, i); return true; }
      }
      return false;
    };
    defects.forEach((_, i) => tryItem(i, new Set()));
    const by = new Map([...owner].map(([f, i]) => [i, f]));
    defects.forEach((d, i) => rows.push({ fixture, id: d.id, type: d.type, selector: d.selector, caught: by.has(i), by: by.get(i)?.id ?? null, reviewed: !!findings[fixture] }));
    unplanned.push(...list.filter(f => !owner.has(f)).map(f => ({ fixture, id: f.id, problem: f.problem })));
  }
  const caught = rows.filter(r => r.caught).length, missing = scored.map(([f]) => f).filter(f => !findings[f]);
  return { layer: 'agent', caught, total: rows.length, recall: rows.length ? caught / rows.length : 1, missing, falsePositives, unplanned, rows };
}

// Static server for evals/fixtures (no directory listing, nothing outside the folder).
const serve = port => new Promise(ok => {
  const root = join(EVALS, 'fixtures'), types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.json': 'application/json' };
  const server = createServer((req, res) => {
    const f = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, ''));
    if (!f.startsWith(root + '/') || !existsSync(f)) { res.statusCode = 404; return res.end(); }
    res.setHeader('content-type', types[extname(f)] ?? 'application/octet-stream'); res.end(readFileSync(f));
  });
  server.listen(port, '127.0.0.1', () => ok(server));
});

const print = r => {
  console.log(`${r.layer} layer: caught ${r.caught}/${r.total} (recall ${(r.recall * 100).toFixed(0)}%), false positives on clean.html ${r.falsePositives.length}`);
  if (r.missing.length) console.log(`  NO RESULT FILE (counted as failed): ${r.missing.join(', ')}`);
  for (const f of [...new Set(r.rows.map(x => x.fixture))]) {
    const rs = r.rows.filter(x => x.fixture === f), miss = rs.filter(x => !x.caught);
    console.log(`  ${f}: ${rs.length - miss.length}/${rs.length}${miss.length ? ' | missed: ' + miss.map(x => `${x.id} ${x.type} ${x.selector || x.metric || ''}`).join('; ') : ''}`);
  }
  for (const p of r.falsePositives) console.log(`  FALSE POSITIVE ${p.fixture}${p.width ? ' [' + p.width + ']' : ''}: ${p.metric ?? p.id} ${p.kind ?? ''} ${p.selector ?? p.problem ?? ''}`);
  if (r.unplanned?.length) console.log(`  not planted (check by hand, may be real): ${r.unplanned.length}`);
};

const isCli = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isCli) {
  const args = process.argv.slice(2), opt = n => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };
  const expected = JSON.parse(readFileSync(join(EVALS, 'expected.json'), 'utf8'));
  const names = Object.keys(expected.fixtures), base = n => n.replace(/\.html$/, '');
  const readJson = f => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);
  const runs = n => [[], ...(expected.fixtures[n].capture ?? [])]; // the plain --reflow run, then the fixture's extra runs
  const runDir = (dir, n, i) => (i ? join(dir, base(n), 'run' + i) : join(dir, base(n)));
  // One metrics object per fixture: the viewports of all its runs (null when the plain run left nothing).
  const readMetrics = (dir, n) => { const all = runs(n).map((_, i) => readJson(join(runDir(dir, n, i), 'metrics.json'))); return all[0] ? { viewports: all.flatMap(m => m?.viewports ?? []) } : null; };
  let r;
  if (args.includes('--serve')) {
    const server = await serve(Number(opt('--serve')) || 0);
    console.log(`serving evals/fixtures at http://127.0.0.1:${server.address().port}/ (Ctrl+C to stop): ${names.join(', ')}`);
    await new Promise(() => {});
  }
  if (opt('--findings')) {
    r = scoreFindings(expected, Object.fromEntries(names.map(n => [n, readJson(join(resolve(opt('--findings')), base(n) + '.json'))])));
  } else {
    let dir = opt('--metrics') && resolve(opt('--metrics'));
    if (!dir) {
      const capture = join(resolve(opt('--scripts') ?? HERE), 'capture.mjs');
      if (!existsSync(capture)) { console.error(`eval-score: no capture.mjs in ${dirname(capture)}`); process.exit(2); }
      dir = resolve(opt('--out') ?? mkdtempSync(join(tmpdir(), 'ui-ux-polish-eval-')));
      const server = await serve(0);
      try {
        for (const n of names) for (const [i, extra] of runs(n).entries()) {
          const out = runDir(dir, n, i); mkdirSync(out, { recursive: true });
          const flags = extra.map(a => (/\.mjs$/.test(a) ? join(EVALS, a) : a)); // hook files live under evals/
          const run = await promisify(execFile)('node', [capture, `http://127.0.0.1:${server.address().port}/${n}`, '--out', out, '--reflow', '--wait', '300', ...flags], { timeout: 180000 })
            .then(x => ({ code: 0, ...x }), e => ({ code: e.code, stdout: e.stdout ?? '', stderr: e.stderr ?? String(e) }));
          if (run.code === 3) { console.log(`eval-score: skipped, ego-browser not reachable: ${run.stdout.trim()}`); process.exit(3); }
          if (run.code !== 0) console.error(`eval-score: capture ${n}${i ? ' run' + i : ''} exit ${run.code}: ${(run.stdout + run.stderr).trim().split('\n').slice(-2).join(' | ')}`);
        }
      } finally { server.close(); }
      console.error(`captures: ${dir}`); // stderr: --json output stays parseable
    }
    r = scoreMetrics(expected, Object.fromEntries(names.map(n => [n, readMetrics(dir, n)])));
  }
  if (args.includes('--json')) console.log(JSON.stringify(r, null, 2)); else print(r);
  process.exit(r.missing.length || r.falsePositives.length || (r.layer === 'machine' && r.caught < r.total) ? 1 : 0);
}
