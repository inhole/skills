#!/usr/bin/env node
// 되풀이되는 카드 줄의 간격 재기(#173): kinds/compare/more.md의 재는 코드를 그대로 돌려, 이음매만 넓은 줄에서 다른 값이 나오고 고른 줄은 한 값인지 본다.
import { chromium } from 'playwright';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const doc = name => readFileSync(new URL(`../kinds/compare/${name}`, import.meta.url), 'utf8');
assert(/되풀이되는 줄.*이음매.*이웃 간격/.test(doc('reference.md')), 'compare reference.md에 되풀이되는 줄 점검 항목 없음');
const code = doc('more.md').match(/## 되풀이되는 줄 간격 재기\n[\s\S]*?```js\n([\s\S]*?)\n```/)?.[1];
assert(code, 'more.md에 간격 재는 코드 없음');

const browser = await chromium.launch({ headless: true, ...(process.env.CAPTURE_CHANNEL === 'chromium' ? {} : { channel: process.env.CAPTURE_CHANNEL ?? 'chrome' }) });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 300 } });
  // 카드 3장짜리 묶음과 그 사본. 흐르는 중(translateX)이고 이음매는 창 밖에 있다. 묶음 안 간격 16px
  const gaps = async seam => {
    const set = `<div style="display:flex;gap:16px;margin-right:${seam}px">${'<div class="card" style="width:200px;height:80px;flex:none;background:#cde"></div>'.repeat(3)}</div>`;
    await page.setContent(`<div style="overflow:hidden"><div style="display:flex;width:max-content;transform:translateX(-37.5px)">${set}${set}</div></div>`);
    return page.evaluate(code.replace('카드 선택자', '.card'));
  };
  assert.deepEqual(await gaps(16), [16, 16, 16, 16, 16]);
  assert.deepEqual(await gaps(64), [16, 16, 64, 16, 16]);
} finally {
  await browser.close();
}
console.log('되풀이되는 줄 간격 재기 통과');
