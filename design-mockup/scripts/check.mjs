#!/usr/bin/env node
// Lint mockup HTML files before capture: no external resources, colours only as :root tokens, required states, doctype, viewport meta.
// Usage: node check.mjs <file.html|dir> [...] [--states default,empty,error]
// Exit 0 = all pass, 1 = problems (one line each: file: rule: detail), 2 = usage.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const COLOR = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/gi;

export function check(html, states = ['default', 'empty', 'error']) {
  const out = [];
  const noComments = html.replace(/<!--[\s\S]*?-->/g, '');
  // 1. External resources: http(s) or protocol-relative in src/href/srcset/url()/@import.
  for (const m of noComments.matchAll(/\b(?:src|href|srcset|action|poster)\s*=\s*["']?\s*((?:https?:)?\/\/[^"'\s>]+)|url\(\s*["']?((?:https?:)?\/\/[^"')]+)|@import\s+["']((?:https?:)?\/\/[^"']+)/gi))
    out.push(['external', m[1] || m[2] || m[3]]);
  // 2. Colours outside :root: <style> bodies minus :root blocks, style="" attributes, SVG fill/stroke/stop-color attributes.
  const styles = [...noComments.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1].replace(/\/\*[\s\S]*?\*\//g, ''));
  // Declaration blocks only, so ID selectors such as #bad are not read as colours.
  const css = styles.map(s => s.replace(/:root\b[^{]*\{[^}]*\}/g, '')).join('\n').match(/\{[^{}]*\}/g)?.join('\n') ?? '';
  const attrs = [...noComments.matchAll(/\s(?:style|fill|stroke|stop-color|color|bgcolor)\s*=\s*("[^"]*"|'[^']*')/gi)].map(m => m[1]).join('\n');
  for (const src of [css, attrs]) for (const m of src.matchAll(COLOR)) out.push(['colour', `${m[0]} outside :root (use var(--token))`]);
  if (!styles.some(s => /:root\b[^{]*\{[^}]*--[\w-]+\s*:/.test(s))) out.push(['tokens', 'no :root { --token: … } block']);
  // 3. Required states: data-state="<name>" (one element may list several, space-separated).
  const have = new Set([...noComments.matchAll(/\bdata-state\s*=\s*["']([^"']+)["']/gi)].flatMap(m => m[1].split(/\s+/)));
  for (const s of states) if (!have.has(s)) out.push(['state', `missing data-state="${s}"`]);
  // 4. Doctype first, or the page renders in quirks mode.
  if (!/^\s*<!doctype html>/i.test(noComments)) out.push(['doctype', 'first line must be <!doctype html>']);
  // 5. Viewport meta, or phone-width captures fall back to a 980px layout.
  if (!/<meta[^>]+name\s*=\s*["']viewport["']/i.test(noComments)) out.push(['viewport', 'missing <meta name="viewport" content="width=device-width, initial-scale=1">']);
  return out;
}

const files = p => statSync(p).isDirectory() ? readdirSync(p).filter(f => f.endsWith('.html')).sort().map(f => join(p, f)) : [p];

if (process.argv[1] && fileURLToPath(import.meta.url) === (await import('node:fs')).realpathSync(process.argv[1])) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--states');
  const states = i < 0 ? undefined : args.splice(i, 2)[1].split(',').filter(Boolean);
  if (!args.length) { console.error('usage: node check.mjs <file.html|dir> [...] [--states default,empty,error]'); process.exit(2); }
  let bad = 0, n = 0;
  for (const f of args.flatMap(files)) {
    n++;
    const probs = check(readFileSync(f, 'utf8'), states);
    for (const [rule, detail] of probs) console.log(`${f}: ${rule}: ${detail}`);
    if (probs.length) bad++;
  }
  if (!n) { console.error('no .html files'); process.exit(2); }
  console.log(`checked ${n}, failed ${bad}`);
  process.exit(bad ? 1 : 0);
}
