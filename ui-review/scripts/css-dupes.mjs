#!/usr/bin/env node
// Find selectors defined in more than one rule block in the same context (same @media / parent).
// Two blocks for one selector merge in the browser: a glyph rule plus a border/rotate rule renders a broken icon.
// Usage: node css-dupes.mjs <file-or-dir>... [--json]
// Scope: plain CSS, SCSS, Less files. CSS-in-JS and Tailwind classes are not parsed.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const inputs = args.filter(a => a !== '--json');
if (!inputs.length) { console.error('usage: node css-dupes.mjs <file-or-dir>... [--json]'); process.exit(2); }

const EXT = new Set(['.css', '.scss', '.less', '.pcss']);
const files = [];
const walk = p => {
  const st = statSync(p);
  if (st.isDirectory()) { for (const n of readdirSync(p)) if (!/^(node_modules|\.git|dist|build|\.next|out)$/.test(n)) walk(join(p, n)); }
  else if (EXT.has(extname(p))) files.push(p);
};
inputs.forEach(walk);

export function parse(src, file) {
  // Blank comments but keep newlines so line numbers stay right.
  src = src.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
  if (/\.(scss|less)$/.test(file)) src = src.replace(/(^|[^:"'])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length));
  const rules = [], stack = [];
  let buf = '', line = 1, start = 1;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'") { let j = i + 1; while (j < src.length && src[j] !== c) { if (src[j] === '\\') j++; if (src[j] === '\n') line++; j++; } buf += src.slice(i, j + 1); i = j; continue; }
    if (c === '{') { stack.push({ prelude: buf.trim().replace(/\s+/g, ' '), line: start, decls: [] }); buf = ''; continue; }
    if (c === ';' || c === '}') {
      if (buf.trim() && stack.length) stack.at(-1).decls.push(buf.trim());
      buf = '';
      if (c === '}') {
        const r = stack.pop();
        const ctx = stack.map(s => s.prelude).join(' » ');
        if (r && !r.prelude.startsWith('@') && !/@(keyframes|font-face)/.test(ctx)) rules.push({ ...r, ctx, file });
      }
      continue;
    }
    if (c === '\n') line++;
    if (!buf.trim() && /\S/.test(c)) start = line;
    buf += c;
  }
  return rules;
}

const splitSelectors = s => { const out = []; let depth = 0, cur = ''; for (const ch of s) { if (ch === '(' || ch === '[') depth++; if (ch === ')' || ch === ']') depth--; if (ch === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
const decls = r => Object.fromEntries(r.decls.map(d => { const i = d.indexOf(':'); return i < 0 ? null : [d.slice(0, i).trim(), d.slice(i + 1).trim()]; }).filter(Boolean));

const bySel = new Map();
for (const f of files) for (const r of parse(readFileSync(f, 'utf8'), f)) {
  if (!r.decls.length) continue;
  for (const s of splitSelectors(r.prelude)) {
    const key = `${r.ctx}\u0000${s}`;
    if (!bySel.has(key)) bySel.set(key, []);
    bySel.get(key).push({ file: r.file, line: r.line, props: decls(r) });
  }
}

const found = [];
for (const [key, defs] of bySel) {
  if (defs.length < 2) continue;
  const [ctx, selector] = key.split('\u0000');
  const overridden = [], added = new Set();
  const first = defs[0].props;
  for (const d of defs.slice(1)) for (const [p, v] of Object.entries(d.props)) {
    if (p in first && first[p] !== v) overridden.push(`${p}: ${first[p]} → ${v}`);
    else if (!(p in first)) added.add(p);
  }
  found.push({ selector, ctx: ctx || null, at: defs.map(d => `${d.file}:${d.line}`), overridden, added: [...added] });
}
// Merges that add new properties (the broken-icon pattern) and cross-file duplicates first.
found.sort((a, b) => (b.added.length > 0) - (a.added.length > 0) || new Set(b.at.map(x => x.split(':')[0])).size - new Set(a.at.map(x => x.split(':')[0])).size);

if (asJson) console.log(JSON.stringify(found, null, 2));
else {
  console.log(`${files.length} files, ${found.length} selectors defined more than once`);
  for (const f of found) console.log(`${f.at.join(', ')}  ${f.selector}${f.ctx ? `  [in ${f.ctx}]` : ''}${f.added.length ? `  +adds: ${f.added.join(', ')}` : ''}${f.overridden.length ? `  overrides: ${f.overridden.join('; ')}` : ''}`);
}
