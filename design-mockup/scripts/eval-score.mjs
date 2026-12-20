#!/usr/bin/env node
// Score design-mockup against planted defects (evals/fixtures) and fixed briefs (evals/briefs). Answers: evals/expected.json. See evals/README.md.
// Machine layer (check.mjs + capture pass criteria on the fixtures):
//   node eval-score.mjs [--check <check.mjs>] [--capture-flags "--reflow"] [--gate contrast,overflow,clipped,focus,formFields]
//                       [--no-capture] [--out <dir>] [--json]
//     --check scores another copy of check.mjs (an older version). The capture step serves evals/fixtures, runs ui-ux-polish capture.mjs
//     at 1440x600,390x600 plus --capture-flags, and counts a metric only when it is in --gate (the version's pass criteria, variants.md §3).
//   node eval-score.mjs --metrics <dir> [...]   rescore <dir>/<fixture>/metrics.json from an earlier --out, no browser.
// Agent layer (outputs of a full skill run per brief). Every version is scored with this version's check.mjs and --gate (one ruler):
//   node eval-score.mjs --runs <dir>[,<dir>…] [--vs <dir>[,<dir>…]] [--calibration <file>] [--json]
//     scores <dir>/<brief>/ against the brief's assertions; `judge` assertions are read from <dir>/<brief>/judge.json
//     ({ "<id>": { "pass": true, "why": "…" } }). --calibration: the judge's answers to expected.json calibration cases
//     ([{ "for": "<id>", "pass": true }, …] in case order). Only judge items it got all right are scored; without it no judge item is.
//     --vs: the old version's runs; prints per assertion new/old pass counts and marks 변별·변별 못 함·퇴보 (exit 1 on 퇴보).
// Exit 1: an item or assertion missed, a false positive on clean.html, or a missing result. Exit 3: ego-browser not reachable. Exit 2: usage.
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { check as checkNow } from './check.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVALS = join(HERE, '..', 'evals');
const UX = join(HERE, '..', '..', 'ui-ux-polish', 'scripts');
export const GATE = ['contrast', 'overflow', 'clipped', 'focus', 'formFields']; // this version's capture pass criteria (variants.md §3)
const INTENDED = new Set(['ellipsis', 'line-clamp']); // clipped kinds the pass criteria allow

// `--x` must not match `--x2`.
const has = (hay, key) => new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w-])').test(hay);
const loadUx = async () => {
  if (!existsSync(join(UX, 'eval-score.mjs'))) throw new Error(`ui-ux-polish scripts not found next to this skill (${UX})`);
  return import(pathToFileURL(join(UX, 'eval-score.mjs')).href); // LISTS: where each metric keeps its items in metrics.json
};
const metricItems = (LISTS, v, metric) => LISTS[metric](v).filter(x => metric !== 'clipped' || !INTENDED.has(x.kind));

// AI defaults a script can count in mockup HTML (judge-defaults.md 3, 4, 5, 6, 13). Each counts once per variant.
export const DEFAULTS = {
  eyebrow: h => /\{[^{}]*text-transform\s*:\s*uppercase[^{}]*letter-spacing\s*:\s*(?!0[^.]|normal|-)[^{}]*\}|\{[^{}]*letter-spacing\s*:\s*(?!0[^.]|normal|-)[^{}]*text-transform\s*:\s*uppercase[^{}]*\}/i.test(h),
  numbering: h => new Set([...h.matchAll(/>\s*0([1-9])\s*(?=[<.\/·—-])/g)].map(m => m[1])).size >= 2,
  arrow: h => /(?:→|&rarr;|⟶|➜|➝)\s*</.test(h),
  gradient: h => /(?:linear|radial|conic)-gradient\(/i.test(h),
  monospace: h => { // a mono font named in font-family or the font shorthand, directly or through a var(--token) defined as one
    const mono = /monospace|SF ?Mono|Menlo|Consolas|Courier|\bMono\b/i;
    const tokens = new Set([...h.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)].filter(m => mono.test(m[2])).map(m => m[1]));
    return [...h.matchAll(/(?<![\w-])font(?:-family)?\s*:\s*([^;}]+)/gi)].some(([, v]) => mono.test(v) || [...v.matchAll(/var\(\s*(--[\w-]+)/g)].some(m => tokens.has(m[1])));
  },
};
export const countDefaults = html => Object.keys(DEFAULTS).filter(k => DEFAULTS[k](html.replace(/<!--[\s\S]*?-->/g, '')));

// Judge items not to score: wrong on a known-answer case (expected.calibration), no case at all, or every judge item when there are no answers.
// answers: [{ for, pass }] in case order, or null.
export function calibrationFails(expected, answers) {
  const judges = Object.values(expected.briefs ?? {}).flatMap(b => b.assertions).filter(a => a.kind === 'judge').map(a => a.id);
  if (!answers) return new Set(judges);
  const cases = expected.calibration?.cases ?? [], sameAs = expected.calibration?.same_as ?? {}, fails = new Set();
  cases.forEach((c, i) => { const a = answers[i]; if (!a || a.for !== c.for || a.pass !== c.pass) fails.add(c.for); });
  for (const id of judges) if (!cases.some(c => c.for === (sameAs[id] ?? id)) || fails.has(sameAs[id])) fails.add(id);
  return fails;
}

// checks: { fixture: [[rule, detail], …] }, metrics: { fixture: metrics.json | null } or null when capture was skipped.
export function scoreMachine(expected, checks, metrics, LISTS, gate = GATE) {
  const rows = [], falsePositives = [], missing = [];
  for (const [fixture, { defects }] of Object.entries(expected.fixtures)) {
    const probs = checks[fixture] ?? [], vps = metrics?.[fixture]?.viewports ?? [];
    if (metrics && !metrics[fixture]) missing.push(fixture);
    if (!defects.length) {
      falsePositives.push(...probs.map(([rule, detail]) => ({ fixture, by: 'check', what: `${rule}: ${detail}` })));
      for (const v of vps) for (const m of gate) for (const x of metricItems(LISTS, v, m)) falsePositives.push({ fixture, by: `capture [${v.width}]`, what: `${m} ${x.kind ?? ''} ${x.selector}` });
      continue;
    }
    for (const d of defects) {
      const byCheck = d.check && probs.some(([rule, detail]) => rule === d.check && (!d.selector || has(detail, d.selector)));
      const widths = d.metric && metrics && gate.includes(d.metric)
        ? vps.filter(v => metricItems(LISTS, v, d.metric).some(x => (!d.kind || x.kind === d.kind) && (!d.selector || has(x.selector ?? '', d.selector)))).map(v => v.width) : [];
      rows.push({ fixture, id: d.id, what: d.what, caught: !!byCheck || widths.length > 0, by: [byCheck && 'check', widths.length && `capture ${widths.join(',')}`].filter(Boolean).join(' + ') });
    }
  }
  const caught = rows.filter(r => r.caught).length;
  return { layer: 'machine', caught, total: rows.length, falsePositives, missing, rows };
}

// Minimal glob: `**` any path, `*` one segment, `?` one character. Paths are relative to the run folder.
const walk = d => readdirSync(d).flatMap(f => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const glob = (root, g) => {
  const re = new RegExp('^' + g.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\u0000/g, '(?:.*/)?') + '$');
  return walk(root).filter(f => re.test(relative(root, f).split('\\').join('/')));
};

// One assertion against one run folder. Returns { pass, why }.
export function assert1(a, root, LISTS, gate = GATE) {
  const files = a.glob ? glob(root, a.glob) : [], read = f => readFileSync(f, 'utf8'), re = a.pattern && new RegExp(a.pattern, 'm');
  switch (a.kind) {
    case 'exists': return { pass: files.length > 0, why: `${files.length} match ${a.glob}` };
    case 'absent': return { pass: files.length === 0, why: `${files.length} match ${a.glob}` };
    case 'count': return { pass: files.length === a.n, why: `${files.length} match ${a.glob}, want ${a.n}` };
    case 'contains': { // every matched file has the pattern (a heading: pattern starts with ^#)
      const bad = files.filter(f => !re.test(read(f)));
      return { pass: files.length > 0 && !bad.length, why: files.length ? (bad.length ? `no /${a.pattern}/ in ${bad.map(f => relative(root, f)).join(', ')}` : `${files.length} files`) : `nothing matches ${a.glob}` };
    }
    case 'check': { // this version's check.mjs on every mockup, optionally only one rule; `states` = the states the brief asks for
      const probs = files.flatMap(f => checkNow(read(f), a.states).filter(([r]) => !a.rule || r === a.rule).map(([r, d]) => `${relative(root, f)} ${r}: ${d}`));
      return { pass: files.length > 0 && !probs.length, why: files.length ? (probs.slice(0, 3).join(' | ') || `${files.length} files clean`) : `nothing matches ${a.glob}` };
    }
    case 'capture': { // every rendered variant has a metrics.json, and each passes the gate: nothing in the gated lists, no console errors, no page h-scroll
      if (!LISTS) return { pass: false, why: 'ui-ux-polish scripts not found' };
      const uncaptured = glob(root, 'mockup-*/[A-Z].html').filter(f => !existsSync(join(dirname(f), 'shots', f.slice(-6, -5), 'metrics.json')));
      if (uncaptured.length) return { pass: false, why: `no shots/<variant>/metrics.json for ${uncaptured.map(f => relative(root, f)).join(', ')}` };
      const bad = files.flatMap(f => JSON.parse(read(f)).viewports.flatMap(v => [
        ...gate.flatMap(m => metricItems(LISTS, v, m).map(x => `${m} ${x.kind ?? ''} ${x.selector}`)),
        ...(v.console?.length ? [`console ${v.console.length}`] : []), ...(v.overflow?.page ? ['page h-scroll'] : []),
      ].map(x => `${relative(root, f)} [${v.width}] ${x}`)));
      return { pass: files.length > 0 && !bad.length, why: files.length ? (bad.slice(0, 3).join(' | ') || `${files.length} captures pass`) : `nothing matches ${a.glob}` };
    }
    case 'defaults': { // machine-countable AI defaults per variant, at most a.max
      const counts = files.map(f => [relative(root, f), countDefaults(read(f))]), over = counts.filter(([, c]) => c.length > a.max);
      return { pass: files.length > 0 && !over.length, why: files.length ? counts.map(([f, c]) => `${f} ${c.length}${c.length ? ` (${c.join(', ')})` : ''}`).join(' | ') : `nothing matches ${a.glob}` };
    }
    case 'judge': {
      const j = existsSync(join(root, 'judge.json')) ? JSON.parse(read(join(root, 'judge.json')))[a.id] : undefined;
      return j ? { pass: j.pass === true, why: j.why ?? '' } : { pass: false, why: 'no judge.json entry (counted as failed)' };
    }
    default: throw new Error(`unknown assertion kind ${a.kind}`);
  }
}

export function scoreRuns(expected, dir, LISTS, gate = GATE, skip = new Set()) {
  const rows = [], missing = [], skipped = [];
  for (const [brief, { assertions }] of Object.entries(expected.briefs)) {
    const root = join(dir, brief.replace(/\.md$/, ''));
    const scored = assertions.filter(a => !skip.has(a.id)); skipped.push(...assertions.filter(a => skip.has(a.id)).map(a => a.id));
    if (!existsSync(root)) { missing.push(brief); rows.push(...scored.map(a => ({ fixture: brief, id: a.id, what: a.what, caught: false, by: 'NO RESULT FOLDER' }))); continue; }
    for (const a of scored) { const r = assert1(a, root, LISTS, gate); rows.push({ fixture: brief, id: a.id, what: a.what, caught: r.pass, by: r.why }); }
  }
  const caught = rows.filter(r => r.caught).length;
  return { layer: 'agent', dir, caught, total: rows.length, falsePositives: [], missing, skipped, rows };
}

// Per assertion: how many runs passed on each side. 변별 = new passes more often; 변별 못 함 = both always pass or both always fail; 퇴보 = old passes more often.
export function compare(news, olds) {
  const ids = news[0].rows.map(r => r.id), pass = (rs, id) => rs.filter(r => r.rows.find(x => x.id === id)?.caught).length;
  return ids.map(id => {
    const n = pass(news, id), o = pass(olds, id), nr = n / news.length, or = o / olds.length;
    const mark = nr > or ? '변별' : nr < or ? '퇴보' : (nr === 1 || nr === 0) ? '변별 못 함' : '같음';
    return { id, brief: news[0].rows.find(x => x.id === id).fixture, new: `${n}/${news.length}`, old: `${o}/${olds.length}`, mark };
  });
}

const serve = () => new Promise(ok => {
  const root = join(EVALS, 'fixtures');
  const server = createServer((req, res) => {
    const f = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, ''));
    if (!f.startsWith(root + '/') || !existsSync(f)) { res.statusCode = 404; return res.end(); }
    res.setHeader('content-type', extname(f) === '.html' ? 'text/html; charset=utf-8' : 'application/octet-stream'); res.end(readFileSync(f));
  });
  server.listen(0, '127.0.0.1', () => ok(server));
});

const print = r => {
  console.log(`${r.layer} layer${r.dir ? ` ${r.dir}` : ''}: ${r.caught}/${r.total}${r.layer === 'machine' ? `, false positives on clean.html ${r.falsePositives.length}` : ''}`);
  if (r.skipped?.length) console.log(`  NOT SCORED (judge not calibrated or wrong on a known case): ${r.skipped.join(', ')}`);
  if (r.missing.length) console.log(`  NO RESULT (counted as failed): ${r.missing.join(', ')}`);
  for (const x of r.rows) console.log(`  ${x.caught ? 'ok  ' : 'MISS'} ${x.fixture} ${x.id} ${x.what ?? ''}${x.by ? ` (${x.by})` : ''}`);
  for (const p of r.falsePositives) console.log(`  FALSE POSITIVE ${p.fixture} ${p.by}: ${p.what}`);
};

const isCli = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isCli) {
  const args = process.argv.slice(2), opt = n => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };
  const expected = JSON.parse(readFileSync(join(EVALS, 'expected.json'), 'utf8'));
  const gate = opt('--gate') ? opt('--gate').split(',').filter(Boolean) : GATE;
  const ux = await loadUx().catch(e => (console.error(`eval-score: ${e.message}; capture items are not scored`), null));
  const unknown = ux && gate.filter(m => !ux.LISTS[m]);
  if (unknown?.length) { console.error(`eval-score: unknown --gate ${unknown.join(',')}; use metrics.json list names: ${Object.keys(ux.LISTS).join(', ')}`); process.exit(2); }
  let r;
  if (opt('--runs')) {
    const skip = calibrationFails(expected, opt('--calibration') ? JSON.parse(readFileSync(resolve(opt('--calibration')), 'utf8')) : null);
    if (!opt('--calibration')) console.error('eval-score: no --calibration answers, so no judge item is scored (evals/README.md §4)');
    const score = list => list.split(',').filter(Boolean).map(d => scoreRuns(expected, resolve(d), ux?.LISTS, gate, skip));
    const news = score(opt('--runs')), olds = opt('--vs') ? score(opt('--vs')) : [];
    if (olds.length) {
      const table = compare(news, olds);
      if (args.includes('--json')) console.log(JSON.stringify({ news, olds, table }, null, 2));
      else {
        for (const x of [...news, ...olds]) print(x);
        console.log('\nper assertion (new / old):');
        for (const t of table) console.log(`  ${t.mark.padEnd(6)} ${t.brief} ${t.id} ${t.new} / ${t.old}`);
        const tally = m => table.filter(t => t.mark === m).length;
        console.log(`변별 ${tally('변별')}, 변별 못 함 ${tally('변별 못 함')}, 같음 ${tally('같음')}, 퇴보 ${tally('퇴보')}`);
      }
      process.exit([...news, ...olds].some(x => x.missing.length) || table.some(t => t.mark === '퇴보') ? 1 : 0);
    }
    r = news.length === 1 ? news[0] : null;
    if (!r) { for (const x of news) print(x); process.exit(news.some(x => x.missing.length || x.caught < x.total) ? 1 : 0); }
  } else {
    const checkPath = resolve(opt('--check') ?? join(HERE, 'check.mjs'));
    if (!existsSync(checkPath)) { console.error(`eval-score: no ${checkPath}`); process.exit(2); }
    const { check } = await import(pathToFileURL(checkPath).href);
    const names = Object.keys(expected.fixtures), base = n => n.replace(/\.html$/, '');
    const checks = Object.fromEntries(names.map(n => [n, check(readFileSync(join(EVALS, 'fixtures', n), 'utf8'))]));
    let dir = opt('--metrics') && resolve(opt('--metrics'));
    if (!dir && !args.includes('--no-capture') && ux) {
      dir = resolve(opt('--out') ?? mkdtempSync(join(tmpdir(), 'design-mockup-eval-')));
      const server = await serve(), flags = (opt('--capture-flags') ?? '--reflow').split(/\s+/).filter(Boolean);
      try {
        for (const n of names) {
          const out = join(dir, base(n)); mkdirSync(out, { recursive: true });
          const run = await promisify(execFile)('node', [join(UX, 'capture.mjs'), `http://127.0.0.1:${server.address().port}/${n}`, '--out', out, '--viewports', '1440x600,390x600', '--wait', '300', ...flags], { timeout: 180000 })
            .then(x => ({ code: 0, ...x }), e => ({ code: e.code, stdout: e.stdout ?? '', stderr: e.stderr ?? String(e) }));
          if (run.code === 3) { console.log(`eval-score: ego-browser not reachable: ${run.stdout.trim()}`); process.exit(3); }
          if (run.code !== 0) console.error(`eval-score: capture ${n} exit ${run.code}: ${(run.stdout + run.stderr).trim().split('\n').slice(-2).join(' | ')}`);
        }
      } finally { server.close(); }
      console.error(`captures: ${dir}`);
    }
    const metrics = dir ? Object.fromEntries(names.map(n => { const f = join(dir, base(n), 'metrics.json'); return [n, existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null]; })) : null;
    r = scoreMachine(expected, checks, metrics, ux?.LISTS, gate);
    if (!metrics) console.log('note: capture not run (--no-capture, or ui-ux-polish missing): only check items can be caught');
  }
  if (args.includes('--json')) console.log(JSON.stringify(r, null, 2)); else print(r);
  process.exit(r.missing.length || r.falsePositives.length || r.caught < r.total ? 1 : 0);
}
