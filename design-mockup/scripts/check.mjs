#!/usr/bin/env node
// Lint mockup HTML files before capture: one self-contained file, colours only as :root tokens, required states, doctype, viewport meta.
// Usage: node check.mjs <file.html|dir> [...] [--states default,empty,error]
// Exit 0 = all pass, 1 = problems (one line each: file: rule: detail), 2 = usage.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// shortcut: common colour names only (not all 148 CSS names), extend when a mockup slips one through.
const NAMES = 'white|black|red|green|blue|gray|grey|silver|orange|yellow|purple|pink|navy|teal|maroon|olive|lime|aqua|fuchsia|brown|gold|beige|ivory|tomato|crimson|indigo|violet|cyan|magenta|coral|salmon|khaki|plum';
const COLOR = new RegExp(`#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\\b|\\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\\(|(?<![\\w-])(?:${NAMES})(?![\\w-])`, 'gi');
const REMOTE = /^\s*(?:https?:)?\/\//i;
// A token block: selector list of only :root / html items (with [attr] or .class), at least one :root. Lookbehind so back-to-back blocks all match.
const ITEM = '(?:html|:root)(?:\\[[^\\]]*\\]|\\.[\\w-]+)*';
const ROOT_BLOCK = new RegExp(`(?<=(?:^|[{};])\\s*)(?=[^{]*:root)${ITEM}(?:\\s*,\\s*${ITEM})*\\s*\\{[^{}]*\\}`, 'g');

export function check(html, states = ['default', 'empty', 'error']) {
  const out = [];
  const doc = html.replace(/^﻿/, '').replace(/<!--[\s\S]*?-->/g, '');
  // 1. Self-contained: no remote URL in resource tags, url() or @import; no local stylesheet or script file either.
  for (const [tag, name] of doc.matchAll(/<(link|script|img|source|video|audio|iframe|embed|object|track|use|image|input)\b[^>]*>/gi)) {
    for (const [, v] of tag.matchAll(/\s(?:src|href|xlink:href|data|poster)\s*=\s*["']?([^"'\s>]+)/gi)) if (REMOTE.test(v)) out.push(['external', v]);
    for (const [, v] of tag.matchAll(/\ssrcset\s*=\s*["']([^"']+)["']/gi)) for (const u of v.split(',')) if (REMOTE.test(u)) out.push(['external', u.trim().split(/\s+/)[0]]);
    const local = /^link$/i.test(name) && /\srel\s*=\s*["']?[^"'>]*\bstylesheet\b/i.test(tag) ? tag.match(/\shref\s*=\s*["']?([^"'\s>]+)/i)?.[1]
      : /^script$/i.test(name) ? tag.match(/\ssrc\s*=\s*["']?([^"'\s>]+)/i)?.[1] : null;
    if (local && !REMOTE.test(local)) out.push(['inline', `${local} (put it in the one <style>, no separate files)`]);
  }
  for (const m of doc.matchAll(/url\(\s*["']?((?:https?:)?\/\/[^"')]+)|@import\s+(?:url\(\s*)?["']?((?:https?:)?\/\/[^"')\s;]+)/gi)) out.push(['external', m[1] || m[2]]);
  // 2. Colours outside :root. Only rule blocks whose selector is just :root (maybe with [attr]) are token blocks;
  //    `:root .card {}` is an ordinary rule. Declaration blocks only, so #id selectors are not colours; url(#id) and strings are not either.
  const styles = [...doc.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1].replace(/\/\*[\s\S]*?\*\//g, ''));
  const css = styles.map(s => s.replace(ROOT_BLOCK, '')).join('\n').match(/\{[^{}]*\}/g)?.join('\n') ?? '';
  const attrs = [...doc.matchAll(/\s(?:style|fill|stroke|stop-color|color|bgcolor)\s*=\s*("[^"]*"|'[^']*')/gi)].map(m => m[1].slice(1, -1)).join('\n');
  for (const src of [css.replace(/"[^"]*"|'[^']*'/g, ''), attrs]) for (const m of src.replace(/url\([^)]*\)/gi, '').matchAll(COLOR)) out.push(['colour', `${m[0]} outside :root (use var(--token))`]);
  if (!styles.some(s => (s.match(ROOT_BLOCK) ?? []).some(b => /--[\w-]+\s*:/.test(b)))) out.push(['tokens', 'no :root { --token: … } block']);
  // 3. Required states: data-state="<name>" on an element (one element may list several, space-separated).
  const have = new Set([...doc.matchAll(/<[a-z][^>]*\sdata-state\s*=\s*["']([^"']+)["']/gi)].flatMap(m => m[1].split(/\s+/)));
  for (const s of states) if (!have.has(s)) out.push(['state', `missing data-state="${s}"`]);
  // 4. Doctype first, or the page renders in quirks mode.
  if (!/^\s*<!doctype html>/i.test(doc)) out.push(['doctype', 'first line must be <!doctype html>']);
  // 5. Viewport meta, or phone-width captures fall back to a 980px layout.
  if (!/<meta[^>]+name\s*=\s*["']viewport["']/i.test(doc)) out.push(['viewport', 'missing <meta name="viewport" content="width=device-width, initial-scale=1">']);
  return out;
}

const usage = msg => { console.error(`${msg}\nusage: node check.mjs <file.html|dir> [...] [--states default,empty,error]`); process.exit(2); };
const files = p => {
  if (!existsSync(p)) usage(`not found: ${p}`);
  return statSync(p).isDirectory() ? readdirSync(p).filter(f => f.endsWith('.html')).sort().map(f => join(p, f)) : [p];
};

// Real paths on both sides so a symlinked skill folder or a path with spaces still runs the CLI.
if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  const args = process.argv.slice(2);
  let states;
  const i = args.indexOf('--states');
  if (i >= 0) {
    states = (args[i + 1] ?? '').split(',').filter(Boolean);
    if (!states.length || args[i + 1].startsWith('--')) usage('--states needs a comma list');
    args.splice(i, 2);
  }
  if (!args.length) usage('no input');
  let bad = 0, n = 0;
  for (const f of args.flatMap(files)) {
    n++;
    const probs = check(readFileSync(f, 'utf8'), states);
    for (const [rule, detail] of probs) console.log(`${f}: ${rule}: ${detail}`);
    if (probs.length) bad++;
  }
  if (!n) usage('no .html files');
  console.log(`checked ${n}, failed ${bad}`);
  process.exit(bad ? 1 : 0);
}
