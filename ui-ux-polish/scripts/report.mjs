#!/usr/bin/env node
// Build an HTML report: findings tables by severity plus screenshots with numbered marks.
// Usage: node report.mjs <findings.json> [--metrics <capture-dir>/metrics.json] [--out report.html]
// Screenshot paths are written relative to the report, so keep the PNGs next to it (or pass paths that resolve from it).
// findings.json: { title, target, date?, findings: [{ id, severity: high|medium|low, verdict: confirmed|partial|false-positive,
//   type?: D1–D6 (references/usability.md §4, shown as "—" when absent), source?: code|metric|screenshot|walk,
//   location, problem, rule?, fix?, evidence?, selector?, marks?: [{ shot: "w1440.png", x, y, w, h }] }],
//   verdict?: { screen?, see, learn, overall, shots?: ["w1440.png"], note? } or an array of them (usability.md §3),
//   dchecks?: { D1: "F2", D2: "none", …, D6: "not checked (login)" },
//   walk?: { task, steps, minimum, backtracks: ["step 4: back to the list to look up the code"] } (usability.md §2) }
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); return i < 0 ? undefined : args[i + 1]; };
const src = args[0];
if (!src || src.startsWith('--')) { console.error('usage: node report.mjs <findings.json> [--metrics metrics.json] [--out report.html]'); process.exit(2); }
const data = JSON.parse(readFileSync(src, 'utf8'));
const outPath = resolve(opt('--out') ?? join(dirname(src), 'report.html'));
const metricsPath = opt('--metrics');
const metrics = metricsPath ? JSON.parse(readFileSync(metricsPath, 'utf8')) : null;

// PNG size from the IHDR header; box coordinates are image pixels (capture uses deviceScaleFactor 1).
const pngSize = file => { try { const b = readFileSync(file); return b.toString('ascii', 12, 16) === 'IHDR' ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } : {}; } catch { return {}; } };

// Attach boxes that capture.mjs resolved from each finding's selector (--marks).
const shots = [];
if (metrics) for (const v of metrics.viewports) {
  const abs = join(dirname(resolve(metricsPath)), v.shot);
  shots.push({ file: relative(dirname(outPath), abs), label: `${v.width}px`, ...pngSize(abs), key: v.shot });
  for (const m of v.marks ?? []) {
    const f = data.findings.find(x => x.id === m.id);
    if (f) for (const b of m.boxes ?? (m.box ? [m.box] : [])) (f.marks ??= []).push({ shot: v.shot, ...b });
  }
}
for (const f of data.findings) for (const m of f.marks ?? []) if (!shots.some(s => s.key === m.shot)) shots.push({ file: m.shot, label: m.shot, key: m.shot, ...pngSize(resolve(dirname(outPath), m.shot)) });

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SEV = { high: 'High', medium: 'Medium', low: 'Low' };
const real = data.findings.filter(f => f.verdict !== 'false-positive');
const fps = data.findings.filter(f => f.verdict === 'false-positive');
const count = s => real.filter(f => f.severity === s).length;

const row = f => `<tr id="f-${esc(f.id)}"><td><b>${esc(f.id)}</b></td><td><span class="sev ${esc(f.severity)}">${esc(SEV[f.severity] ?? f.severity)}</span></td><td>${esc(f.type ?? '—')}</td><td><code>${esc(f.location)}</code></td><td>${esc(f.problem)}</td><td>${esc(f.rule)}</td><td>${esc(f.fix)}</td><td><span class="v ${esc(f.verdict)}">${esc(f.verdict)}</span> ${esc(f.evidence)}</td></tr>`;
const table = list => `<div class="tw"><table><thead><tr><th>#</th><th>Severity</th><th>Type</th><th>Location</th><th>Problem</th><th>Rule</th><th>Fix</th><th>Verdict · evidence</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>`;

const verdicts = data.verdict ? [].concat(data.verdict) : [];
const verdictHtml = verdicts.length ? `<h2>Screen verdict</h2><div class="tw"><table class="vt"><thead><tr><th>Screen</th><th>Easy to see</th><th>Easy to learn</th><th>Overall</th><th>Evidence</th></tr></thead><tbody>${verdicts.map(v =>
  `<tr><td>${esc(v.screen ?? data.target ?? '')}</td><td>${esc(v.see)}</td><td>${esc(v.learn)}</td><td><b>${esc(v.overall)}</b></td><td>${esc([...(v.shots ?? []), v.note].filter(Boolean).join(' · '))}</td></tr>`).join('')}</tbody></table></div>` : '';
const D = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6'];
const dHtml = data.dchecks ? `<p class="dline"><b>D-check</b> ${D.map(k => `${k} ${esc(data.dchecks[k] ?? 'not reported')}`).join(' · ')}</p>` : '';

const w = data.walk;
const walkHtml = w ? `<h2>Task walk</h2><p class="dline">${esc(w.task ?? '')} · <b>steps ${esc(w.steps ?? '?')}</b> (minimum ${esc(w.minimum ?? '?')}) · <b>back-tracks ${(w.backtracks ?? []).length}</b>${(w.backtracks ?? []).map(b => ` · ${esc(b)}`).join('')}</p>` : '';

const shotHtml = s => {
  const marks = real.flatMap(f => (f.marks ?? []).filter(m => m.shot === s.key).map(m => ({ ...m, id: f.id, severity: f.severity })));
  const pct = (v, d) => d ? `${(v / d) * 100}%` : `${v}px`;
  return `<figure><figcaption>${esc(s.label)}</figcaption><div class="shot"${s.width ? ` style="max-width:${s.width}px"` : ''}><img src="${esc(s.file)}" alt="Screenshot ${esc(s.label)}" loading="lazy">${marks.map(m =>
    `<a class="mk ${esc(m.severity)}" href="#f-${esc(m.id)}" style="left:${pct(m.x, s.width)};top:${pct(m.y, s.height)};width:${pct(m.w, s.width)};height:${pct(m.h, s.height)}"><span>${esc(m.id)}</span></a>`).join('')}</div></figure>`;
};

const html = `<!doctype html><html lang="${esc(data.lang ?? 'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(data.title ?? 'UI review')}</title>
<style>
:root{--bg:#fff;--fg:#1a1a1a;--muted:#5c5c5c;--line:#e2e2e2;--high:#b3261e;--medium:#9a5b00;--low:#36618e;--chip:#f3f3f3}
@media (prefers-color-scheme:dark){:root{--bg:#141414;--fg:#ececec;--muted:#a8a8a8;--line:#333;--high:#ff8a80;--medium:#ffb74d;--low:#90caf9;--chip:#232323}}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 system-ui,sans-serif}main{max-width:1200px;margin:0 auto;padding:24px 16px}
h1{font-size:1.5rem;margin:0 0 4px}h2{font-size:1.15rem;margin:32px 0 8px}.meta{color:var(--muted)}
.sum{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0}.sum span{background:var(--chip);border-radius:8px;padding:6px 12px}
.tw{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:900px}table.vt{min-width:600px}.dline{background:var(--chip);border-radius:8px;padding:8px 12px}th,td{border-bottom:1px solid var(--line);padding:8px;text-align:left;vertical-align:top}th{font-size:.85rem;color:var(--muted)}
code{font-size:.85em;word-break:break-all}.sev{font-weight:700}.sev.high{color:var(--high)}.sev.medium{color:var(--medium)}.sev.low{color:var(--low)}.v{font-weight:600}
tr:target{outline:2px solid var(--fg)}.shots{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;align-items:start}
figure{margin:0}figcaption{color:var(--muted);margin-bottom:4px}.shot{position:relative;border:1px solid var(--line)}.shot img{display:block;width:100%;height:auto}
.mk{position:absolute;border:2px solid var(--high);border-radius:3px;text-decoration:none}.mk.medium{border-color:var(--medium)}.mk.low{border-color:var(--low)}
.mk span{position:absolute;top:-2px;left:-2px;transform:translateY(-100%);background:var(--high);color:#fff;font:700 11px/1 system-ui;padding:3px 5px;border-radius:3px;white-space:nowrap}.mk.medium span{background:var(--medium)}.mk.low span{background:var(--low)}
</style></head><body><main>
<h1>${esc(data.title ?? 'UI review')}</h1><p class="meta">${esc(data.target ?? '')} · ${esc(data.date ?? new Date().toISOString().slice(0, 10))}</p>
<div class="sum"><span>High ${count('high')}</span><span>Medium ${count('medium')}</span><span>Low ${count('low')}</span><span>False positives ${fps.length}</span></div>
${data.summary ? `<p>${esc(data.summary)}</p>` : ''}
${verdictHtml}
${walkHtml}
${shots.length ? `<h2>Screenshots</h2><div class="shots">${shots.map(shotHtml).join('')}</div>` : ''}
${['high', 'medium', 'low'].filter(count).map(s => `<h2>${SEV[s]}</h2>${table(real.filter(f => f.severity === s))}`).join('')}
${dHtml}
${fps.length ? `<h2>False positives (checked and dropped)</h2>${table(fps)}` : ''}
</main></body></html>`;
writeFileSync(outPath, html);
console.log(`report: ${outPath} (${real.length} findings, ${fps.length} false positives)`);
