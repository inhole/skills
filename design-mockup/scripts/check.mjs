#!/usr/bin/env node
// Lint mockup HTML files before capture: one self-contained file, colours only as :root tokens, required states, doctype, viewport meta,
// no undefined var(--token), at most 6 font sizes, no vh units, no input labelled only by its placeholder.
// <html data-kind="landing">: no empty image box, no data table, non-default states in a separate data-state-panel.
// <html data-kind="original"> (a copy of an existing design): too many font sizes is a warning, not a failure.
// Usage: node check.mjs <file.html|dir> [...] [--states default,empty,error]
// Exit 0 = all pass (warnings print as file: warn: rule: detail), 1 = problems (one line each: file: rule: detail), 2 = usage.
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

// warn: optional array that collects problems which do not fail the file.
export function check(html, states = ['default', 'empty', 'error'], warn = []) {
  const out = [];
  const doc = html.replace(/^﻿/, '').replace(/<!--[\s\S]*?-->/g, '');
  const kind = doc.match(/<html\b[^>]*\sdata-kind\s*=\s*["']?([\w-]+)/i)?.[1]?.toLowerCase();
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
  // 2b. var(--x) with no fallback must be defined somewhere (a broken reference silently falls back to the browser default).
  // shortcut: `@property --x {…}` alone does not count as a definition; add it when a mockup needs registered properties.
  const decls = css + '\n' + attrs, all = styles.join('\n') + '\n' + attrs;
  const defined = new Set([...all.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
  for (const n of new Set([...all.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].map(m => m[1]))) if (!defined.has(n)) out.push(['token-undefined', `var(${n}) has no --token: definition`]);
  // 2c. Type scale: distinct font-size values outside :root, a var() counted as its :root value when known. 6 leaves room for a small state strip.
  // shortcut: font-size only, not the `font:` shorthand; add it when a mockup slips sizes through it.
  const rootVal = Object.fromEntries(styles.flatMap(s => s.match(ROOT_BLOCK) ?? []).flatMap(b => [...b.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)]).map(m => [m[1], m[2].trim()]));
  const sizes = new Set([...decls.matchAll(/font-size\s*:\s*([^;}"'\n]+)/gi)].map(m => m[1].trim().replace(/\s*!important$/, ''))
    .filter(v => !/^(?:inherit|initial|unset|revert)$/i.test(v)).map(v => v.replace(/^var\(\s*(--[\w-]+)\s*\)$/, (x, n) => rootVal[n] ?? x)));
  if (sizes.size > 6) (kind === 'original' ? warn : out).push(['type-scale', `${sizes.size} font sizes (max 6): ${[...sizes].join(', ')}`]);
  // 2d. vh units: a full-page capture grows with the viewport height, so 100vh boxes come out as empty space (variants.md §3).
  for (const m of decls.replace(/"[^"]*"|'[^']*'/g, '').matchAll(/(?<![\w.-])\d*\.?\d+[dsl]?vh\b/gi)) out.push(['vh', `${m[0]} (use content height or px)`]);
  // 2e. Inputs labelled only by placeholder: the hint disappears on typing and the mockup's markup tends to be copied into code.
  //     A search field needs a name too (aria-label is enough, WCAG 4.1.2); type="hidden" is never shown, so it is skipped.
  const labelFor = new Set([...doc.matchAll(/<label\b[^>]*\sfor\s*=\s*["']?([^"'\s>]+)/gi)].map(m => m[1]));
  for (const m of doc.matchAll(/<(input|textarea)\b[^>]*\splaceholder\s*=[^>]*>/gi)) {
    const tag = m[0], id = tag.match(/\sid\s*=\s*["']?([^"'\s>]+)/i)?.[1], before = doc.slice(0, m.index);
    if (/\stype\s*=\s*["']?hidden\b/i.test(tag)) continue;
    const search = /\stype\s*=\s*["']?search\b/i.test(tag) || /<[a-z][^>]*\srole\s*=\s*["']?search\b[^>]*>(?![\s\S]*<\/(?:form|div|section|search)>)[\s\S]*$/i.test(before);
    const wrapped = before.search(/<label\b[^>]*>(?![\s\S]*<\/label>)[\s\S]*$/i) >= 0;
    if (!/\saria-label(?:ledby)?\s*=/i.test(tag) && !(id && labelFor.has(id)) && !wrapped) out.push(['placeholder-label', `${m[1].toLowerCase()}${id ? '#' + id : ''} has only a placeholder (${search ? 'a search field needs aria-label="…" or a <label>' : 'add <label for> or wrap it in <label>'})`]);
  }
  // 3. Required states: data-state="<name>" on an element (one element may list several, space-separated).
  const have = new Set([...doc.matchAll(/<[a-z][^>]*\sdata-state\s*=\s*["']([^"']+)["']/gi)].flatMap(m => m[1].split(/\s+/)));
  for (const s of states) if (!have.has(s)) out.push(['state', `missing data-state="${s}"`]);
  // 3b. Landing pages (#149): a blank colour box as the picture, an admin-style table and state cards glued to the page end read as unfinished.
  if (kind === 'landing') {
    const IMG = /\b(?:img|image|photo|thumb\w*|pic(?:ture)?|visual|media|illust\w*|figure)\b/i;
    for (const [tag, name, attrs] of doc.matchAll(/<(div|span|figure|i)\b([^>]*)>\s*<\/\1>/gi)) {
      const label = attrs.match(/\s(?:class|id)\s*=\s*["']([^"']*)["']/gi)?.join(' ') ?? '';
      if ((/^figure$/i.test(name) || IMG.test(label.replace(/[-_]/g, ' '))) && !/\srole\s*=\s*["']?img\b/i.test(attrs))
        out.push(['empty-image', `${tag.slice(0, 60)} is an empty box (draw it with CSS/SVG and role="img" aria-label, or a sample-photo frame)`]);
    }
    for (const [tag] of doc.matchAll(/<table\b[^>]*>/gi)) out.push(['landing-table', `${tag.replace(/^[\s\S]*?\sid\s*=\s*["']?([^"'\s>]+)[\s\S]*$/i, '#$1')} in a landing page looks like an admin screen (use cards or feature rows)`]);
    // shortcut: the panel is found by counting its own tag name, so a panel nested in the same tag name confuses it; parse the DOM when that happens.
    for (const m of doc.matchAll(/<[a-z][^>]*\sdata-state\s*=\s*["']([^"']+)["']/gi)) {
      if (m[1].split(/\s+/).every(s => s === 'default')) continue;
      const before = doc.slice(0, m.index), open = [...before.matchAll(/<([a-z][\w-]*)\b[^>]*\sdata-state-panel\b[^>]*>/gi)].pop();
      const seg = open ? before.slice(open.index) : '', count = re => (seg.match(re) ?? []).length;
      const inPanel = open && count(new RegExp(`<${open[1]}\\b`, 'gi')) > count(new RegExp(`</${open[1]}>`, 'gi'));
      if (!inPanel || /<main\b(?![\s\S]*<\/main>)/i.test(before)) out.push(['state-panel', `data-state="${m[1]}" is not in a separate data-state-panel outside <main> (keep state cards apart from the page body)`]);
    }
  }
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
    const warns = [], probs = check(readFileSync(f, 'utf8'), states, warns);
    for (const [rule, detail] of warns) console.log(`${f}: warn: ${rule}: ${detail}`);
    for (const [rule, detail] of probs) console.log(`${f}: ${rule}: ${detail}`);
    if (probs.length) bad++;
  }
  if (!n) usage('no .html files');
  console.log(`checked ${n}, failed ${bad}`);
  process.exit(bad ? 1 : 0);
}
