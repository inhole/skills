// The ready check as a hook for ui-ux-polish capture.mjs: --setup <this file>. It waits inside same-origin iframes too, which capture.mjs does not.
// Another setup can call it last: import ready from this file, then await ready(page).
import { readFileSync } from 'node:fs';

const READY = readFileSync(new URL('./ready.js', import.meta.url), 'utf8');
export default async page => {
  await page.evaluate(`window.__captureReady = ${READY}`);
  await page.waitForFunction(() => window.__captureReady().ready, undefined, { timeout: 10000 }).catch(() => {});
  const { waiting, frames } = await page.evaluate(() => window.__captureReady());
  if (waiting.length) console.log(`ready: not ready after 10s: ${waiting.join(', ')}`);
  return { waiting, frames };
};
