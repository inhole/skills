#!/usr/bin/env node
// Same login across rounds (SKILL.md section 0): someone else using the same browser profile can switch the account between rounds.
// Each round reads who is logged in (a display name, an id in the header) and checks it against the first round's value.
//   In a round:  const { checkAccount } = await import("file://<스킬>/scripts/account.mjs");
//                const a = checkAccount("/abs/run/account.json", await page.evaluate(s => document.querySelector(s)?.innerText.trim() ?? null, SEL));
//                if (!a.ok) throw new Error(a.message);      // stop and tell the user; shots from here on are another account's screen
//   From a shell: node account.mjs <state.json> "<who>"     exit 0 same (or first), 1 changed or not readable, 2 usage
// No value (not logged in, selector missing) always fails and is never recorded: a screen without the login is not the screen that was asked for.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function checkAccount(file, who) {
  const now = who == null || String(who).trim() === '' ? null : String(who).trim();
  const first = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).who : null; // a null left by an older version counts as no record
  if (!now) return { ok: false, who: null, first, message: `계정 표시를 못 읽음${first ? `(첫 라운드: ${first})` : ''}: 로그인·선택자를 확인` };
  if (!first) {
    writeFileSync(file, JSON.stringify({ who: now, at: new Date().toISOString() }));
    return { ok: true, who: now, message: `계정 기록: ${now}` };
  }
  return now === first ? { ok: true, who: now, message: `계정 같음: ${now}` } : { ok: false, who: now, first, message: `계정 바뀜: ${first} → ${now}` };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [file, who] = process.argv.slice(2);
  if (!file) { console.error('usage: node account.mjs <state.json> "<who>"'); process.exit(2); }
  const r = checkAccount(file, who);
  console.log(r.message);
  process.exit(r.ok ? 0 : 1);
}
