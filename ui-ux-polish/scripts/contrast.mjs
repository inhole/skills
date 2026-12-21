#!/usr/bin/env node
// WCAG 2.x contrast ratio for hex colours. Usage: node contrast.mjs <fg> <bg> [...more pairs]
// Example: node contrast.mjs '#868686' '#ffffff' '#9e9e9e' '#fff'   (the # is optional; quote it, or the shell reads it as a comment)
export function ratio(fg, bg) {
  const rgb = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
  const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pairs = process.argv.slice(2);
// Real paths on both sides: symlinked skill folders and paths with spaces still run the CLI.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  if (pairs.length < 2 || pairs.length % 2) { console.error("usage: node contrast.mjs <fg> <bg> [<fg> <bg>...]  hex colours, quoted if they start with # ('#1f2328' '#fff'; an unquoted # starts a shell comment)"); process.exit(2); }
  const bad = pairs.filter(c => !/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c));
  if (bad.length) { console.error(`not a hex colour: ${bad.join(', ')} (convert rgb()/names to hex, e.g. '#1f2328')`); process.exit(2); }
  for (let i = 0; i < pairs.length; i += 2) {
    const r = ratio(pairs[i], pairs[i + 1]);
    console.log(`${pairs[i]} on ${pairs[i + 1]}: ${r.toFixed(2)}:1  text ${r >= 4.5 ? 'pass' : 'FAIL'} (4.5)  large/UI ${r >= 3 ? 'pass' : 'FAIL'} (3)`);
  }
}
