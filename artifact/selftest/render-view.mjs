#!/usr/bin/env node
// 렌더 화면 시험: report·compare 결과를 실제 브라우저 폭(390·1440)에서 연다. 스킬을 고칠 때만 돈다(compare가 설치한 Playwright 재사용).
// 사용: node selftest/render-view.mjs [--skill <다른 판의 스킬 폴더>]   결과 HTML은 selftest/out/view. 실패가 있으면 종료 1.
// 보는 것: 가로 넘침 0(「휴대폰」 전환 뒤 포함), compare 탭 ←/→/Home/End, 인쇄하면 모든 항목,
// 목차(좁은 창: 열기·Esc·바깥 누르기·키보드·지금 절 표시·절 제목 안 가림·인쇄 숨김. 넓은 창: 긴 절 제목 6개로 늘 보이는 세로 목차·본문과 안 겹침·지금 절), 폭 단추는 좁은 화면에서만 숨고 「휴대폰」 보기에서는 남음.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf('--skill');
const SKILL = i < 0 ? join(HERE, '..') : process.argv[i + 1];
const OUT = join(HERE, 'out', 'view');
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const long = '가'.repeat(3) + 'averyveryverylongidentifierwithoutanybreakopportunity'.repeat(2);
const wide = {
  title: '넓은 내용', lead: '긴 표·긴 코드·긴 숫자가 있어도 휴대폰 폭에서 옆으로 넘치지 않는다.',
  stats: [{ value: '123,456,789,012,345원', title: '아주 긴 금액' }, { value: '99.99%', title: '비율' }],
  sections: [
    { title: '긴 표', blocks: [{ type: 'table', columns: ['가', '나', '다', '라', '마', '바'], rows: [[long, '1', '2', '3', '4', '5'], ['a', `\`${long}\``, 'c', 'd', 'e', 'f']] }] },
    { title: '긴 코드', blocks: [{ type: 'text', text: `\`${long}\` 그리고 ${'1234567890'.repeat(6)}` }] },
    { title: '단계', blocks: [{ type: 'steps', items: ['하나', '둘', '셋', '넷', '다섯'] }] },
    { title: '접힌 것', blocks: [{ type: 'details', title: '더 보기', text: long }] },
  ],
};
const longToc = {
  title: '긴 절 제목', lead: '절 제목이 길어도 목차가 늘 보인다.',
  sections: ['주문 목록이 느린 이유는 같은 조회를 주문 수만큼 되풀이하기 때문이다', '한 번에 읽도록 바꾸면 기다리는 시간이 3초에서 1초로 준다', '바꾸는 동안에도 주문은 계속 받을 수 있다',
    '환불 화면은 이번에 바꾸지 않고 다음 달에 따로 본다', '반영한 뒤 하루 동안 오류가 늘지 않는지 지켜본다', '문제가 생기면 10분 안에 이전 화면으로 되돌린다']
    .map(title => ({ title, blocks: [{ type: 'text', text: Array(12).fill('본문 문단입니다. 스크롤이 생길 만큼 길게 둡니다.').join('\n\n') }] })),
};
const mk = n => ({ id: String(n), severity: '변경', title: `항목 ${n}`, why: '이유', tobe: { html: `<div class="mk">바뀐 뒤 ${n}</div>` } });
const cmp = { title: '비교', decisions: [{ id: 'D1', question: '어느 쪽으로 할까', options: ['가', '나'], recommend: '가' }], items: [1, 2, 3, 4].map(mk) };
const render = (kind, src, name) => {
  const out = join(OUT, name);
  try { execFileSync('python3', [join(SKILL, 'render.py'), kind, src, '-o', out], { stdio: 'pipe' }); } catch (x) { if (x.status !== 0 && x.status !== null && x.status > 1) throw x; }
  return out;
};
writeFileSync(join(OUT, 'wide.json'), JSON.stringify(wide));
writeFileSync(join(OUT, 'toc.json'), JSON.stringify(longToc));
writeFileSync(join(OUT, 'cmp.json'), JSON.stringify(cmp));
const docs = {
  example: render('report', join(HERE, '..', 'kinds', 'report', 'example.json'), 'example.html'), // 문서는 이 판 것, 틀만 --skill 것
  wide: render('report', join(OUT, 'wide.json'), 'wide.html'),
  toc: render('report', join(OUT, 'toc.json'), 'toc.html'),
  compare: render('compare', join(OUT, 'cmp.json'), 'cmp.html'),
};

const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); };
const browser = await chromium.launch({ headless: true, ...(process.env.CAPTURE_CHANNEL === 'chromium' ? {} : { channel: process.env.CAPTURE_CHANNEL ?? 'chrome' }) });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
    for (const [name, file] of Object.entries(docs)) {
      await page.goto(pathToFileURL(file).href);
      const over = () => page.evaluate(() => [document.scrollingElement.scrollWidth - innerWidth, document.querySelector('.page').scrollWidth - document.querySelector('.page').clientWidth]);
      const [doc, inner] = await over();
      ok(doc <= 0 && inner <= 0, `${name} ${width}: 가로 넘침 문서 ${doc}px · 본문 ${inner}px`);
      const bar = () => page.evaluate(() => ['.widths', '.toolbar', '.toc-btn'].map(s => !!document.querySelector(s)?.checkVisibility()).join());
      const toc = name !== 'compare'; // example·wide·toc는 절 4개 이상
      if (width === 390) {
        ok(await bar() === `false,${toc},${toc}`, `${name} 390: 폭 단추·막대·목차 단추 보임 ${await bar()} (기대 false,${toc},${toc})`);
        continue;
      }
      await page.click('.toolbar [data-w=phone]');
      await page.setViewportSize({ width: 500, height: 900 }); // 「휴대폰」 보기 중 창을 좁혀도 돌아갈 단추가 남는다
      ok(await bar() === `true,true,${toc}`, `${name} 휴대폰 보기: 폭 단추·막대·목차 단추 보임 ${await bar()} (기대 true,true,${toc})`);
      await page.setViewportSize({ width, height: 900 });
      const [doc2, inner2] = await over();
      ok(doc2 <= 0 && inner2 <= 0, `${name} ${width} 휴대폰 전환: 가로 넘침 문서 ${doc2}px · 본문 ${inner2}px`);
      await page.click('.toolbar [data-w=pc]');
      ok(await page.evaluate(() => document.querySelector('.page').offsetWidth) === 1200, `${name}: PC로 돌아온 본문 폭이 1200이 아님`);
    }
    if (width === 1440) for (const w of [1420, 1440, 1920]) { // 긴 제목 절 6개: 세로 목차가 늘 보이고 본문 1200과 안 겹친다(#164)
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto(pathToFileURL(docs.toc).href);
      const side = () => page.evaluate(() => {
        const l = document.querySelector('#toc-list'), r = l.getBoundingClientRect(), p = document.querySelector('.page').getBoundingClientRect(), a = [...l.querySelectorAll('a')];
        return {
          shown: l.checkVisibility() && a.every(x => { const b = x.getBoundingClientRect(); return b.top >= r.top && b.bottom <= Math.min(r.bottom, innerHeight); }),
          gap: p.left - r.right, left: r.left, body: p.width, over: document.scrollingElement.scrollWidth - innerWidth, cur: a.findIndex(x => x.hasAttribute('aria-current')),
          button: document.querySelector('.toc-btn').checkVisibility(),
        };
      });
      const good = (s, cur) => s.shown && s.gap >= 0 && s.left >= 0 && s.body === 1200 && s.over <= 0 && !s.button && s.cur === cur;
      let s = await side();
      ok(good(s, -1), `toc ${w}: 처음 세로 목차 ${JSON.stringify(s)}`);
      await page.mouse.move(100, 200); // 목차 위에서 휠을 굴려도 본문이 내려간다
      await page.mouse.wheel(0, 600);
      await page.waitForFunction(() => scrollY > 0, undefined, { timeout: 2000 }).catch(() => ok(false, `toc ${w}: 목차 위에서 휠을 굴리면 본문이 안 내려감`));
      await page.evaluate(() => document.querySelector('#s4').scrollIntoView());
      await page.waitForTimeout(100);
      s = await side();
      ok(good(s, 3), `toc ${w}: 스크롤 뒤 세로 목차 ${JSON.stringify(s)} (기대 지금 절 3)`);
      if (!s.shown) continue;
      await page.click('.toc a[href="#s2"]', { timeout: 3000 });
      await page.waitForTimeout(100);
      s = await side();
      ok(good(s, 1), `toc ${w}: 세로 목차에서 고른 뒤 ${JSON.stringify(s)} (기대 지금 절 1)`);
      await page.emulateMedia({ media: 'print' });
      ok(await page.evaluate(() => !document.querySelector('#toc-list').checkVisibility() && getComputedStyle(document.querySelector('.page')).marginLeft === '0px'), `toc ${w}: 인쇄에 세로 목차나 왼쪽 빈칸이 남음`);
      await page.emulateMedia({ media: 'screen' });
    }
    await page.setViewportSize({ width: width === 1440 ? 1280 : width, height: width === 390 ? 844 : 900 }); // 아래는 여닫는 목차(창 폭 1420 미만)
    // 목차로 옮긴 절 제목이 위 고정 막대 밑에 숨지 않는다(WCAG 2.4.11)
    await page.goto(pathToFileURL(docs.example).href);
    const tocState = () => page.evaluate(() => {
      const l = document.querySelector('#toc-list'), r = l.getBoundingClientRect();
      return { open: l.matches(':popover-open'), now: document.querySelector('.toc-btn .now').textContent, cur: l.querySelector('[aria-current]')?.textContent, fits: r.left >= 0 && r.right <= innerWidth && l.scrollWidth <= l.clientWidth };
    });
    let t = await tocState();
    ok(!t.open && t.now === '' && await page.locator('#toc-list a').count() === 5, `example ${width}: 처음 목차 상태 ${JSON.stringify(t)} (기대 닫힘·절 이름 빔·「정해 주실 것」 포함 5줄)`);
    await page.click('.toc-btn');
    t = await tocState();
    ok(t.open && t.fits, `example ${width}: 목차가 안 열리거나 화면을 넘침 ${JSON.stringify(t)}`);
    await page.keyboard.press('Escape');
    ok(!(await tocState()).open, `example ${width}: Esc로 목차가 안 닫힘`);
    await page.click('.toc-btn');
    await page.mouse.click(page.viewportSize().width - 10, 700);
    ok(!(await tocState()).open, `example ${width}: 바깥을 눌러도 목차가 안 닫힘`);
    await page.focus('.toc-btn');
    for (const key of ['Enter', 'Tab', 'Enter']) await page.keyboard.press(key);
    await page.waitForFunction(() => location.hash === '#to-decide', undefined, { timeout: 3000 }).catch(() => ok(false, `example ${width}: 키보드로 첫 절에 못 감`));
    await page.click('.toc-btn');
    await page.click('.toc a[href="#plan"]', { timeout: 3000 });
    await page.waitForTimeout(100);
    t = await tocState();
    ok(!t.open && t.now === '3. 어떻게 바꾸나' && t.cur === '어떻게 바꾸나', `example ${width}: 고른 뒤 목차 상태 ${JSON.stringify(t)}`);
    const [bar, h2] = await page.evaluate(() => [document.querySelector('.toolbar').getBoundingClientRect().bottom, document.querySelector('#plan h2').getBoundingClientRect().top]);
    ok(h2 >= bar, `example ${width}: 목차 이동 뒤 절 제목(top ${Math.round(h2)})이 막대(bottom ${Math.round(bar)}) 밑에 가림`);
    await page.click('.toc-btn');
    await page.emulateMedia({ media: 'print' });
    ok(await page.evaluate(() => !document.querySelector('.toolbar').checkVisibility() && !document.querySelector('#toc-list').checkVisibility()), `example ${width}: 인쇄에 막대·열린 목차가 남음`);
    await page.emulateMedia({ media: 'screen' });
    // compare 탭: ←/→(끝에서 돌기)·Home·End, 선택 탭만 Tab 순서, 패널 이름
    await page.goto(pathToFileURL(docs.compare).href);
    const state = () => page.evaluate(() => ({
      sel: [...document.querySelectorAll('[role=tab]')].findIndex(t => t.getAttribute('aria-selected') === 'true'),
      focus: [...document.querySelectorAll('[role=tab]')].indexOf(document.activeElement),
      shown: [...document.querySelectorAll('.panel')].findIndex(p => !p.hidden),
      tabbable: [...document.querySelectorAll('[role=tab]')].filter(t => t.tabIndex === 0).length,
      named: [...document.querySelectorAll('.panel')].every(p => p.getAttribute('aria-labelledby')),
    }));
    await page.focus('[role=tab]');
    for (const [key, want] of [['ArrowRight', 1], ['End', 3], ['ArrowRight', 0], ['ArrowLeft', 3], ['Home', 0]]) {
      await page.keyboard.press(key);
      const s = await state();
      ok(s.sel === want && s.focus === want && s.shown === want, `compare ${width}: ${key} 뒤 선택 ${s.sel}·포커스 ${s.focus}·보이는 패널 ${s.shown} (기대 ${want})`);
    }
    const s = await state();
    ok(s.tabbable === 1 && s.named, `compare ${width}: Tab으로 들어오는 탭 ${s.tabbable}개(기대 1)·패널 aria-labelledby ${s.named}`);
    // 인쇄: 탭 줄은 숨고 모든 항목이 보인다
    await page.emulateMedia({ media: 'print' });
    const shown = await page.evaluate(() => [...document.querySelectorAll('.panel')].filter(p => getComputedStyle(p).display !== 'none').length);
    ok(shown === 4, `compare ${width}: 인쇄하면 항목 ${shown}/4개만 보임`);
    ok(await page.evaluate(() => getComputedStyle(document.querySelector('.tabs')).display === 'none'), `compare ${width}: 인쇄에 탭 줄이 남음`);
    await page.emulateMedia({ media: 'screen' });
    await page.close();
  }
} finally {
  await browser.close();
}
for (const f of fails) console.log('실패:', f);
console.log(fails.length ? `렌더 화면 시험 실패 ${fails.length}개 (${OUT})` : `렌더 화면 시험 통과 (${OUT})`);
process.exit(fails.length ? 1 : 0);
