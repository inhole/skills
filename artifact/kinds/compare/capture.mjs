#!/usr/bin/env node
// 같은 화면을 지금(before: 허용된 dev 주소 또는 로컬)과 바뀐 뒤(after: 로컬만)로 찍는다 → <out>/before/<id>.png, <out>/after/<id>.png
// 사용: node capture.mjs <screens.json> --out <폴더> [--only before|after] [--settle-ms 0]. 화면별 선택 옵션: css·fullPage·height·actions·mask·routes·cookies·url_before/url_after(reference.md)
//       node capture.mjs --save-auth <dev 주소>   (owner가 창에서 한 번 로그인 → local/.auth/<이름>.json 저장)
// before에 쓸 수 있는 원격 주소는 local/remotes.json(스킬 폴더 기준, CAPTURE_REMOTES로 바꿈)에 적힌 출처만이다. 파일이 없으면 원격은 모두 거부. 원격 쪽은 GET 외 요청을 막아 dev 데이터를 바꾸지 않는다.
// 브라우저: 기본은 설치된 Chrome(channel "chrome")을 headless로. CAPTURE_CHANNEL=chromium 이면 Playwright 번들
// (번들은 `PLAYWRIGHT_BROWSERS_PATH=./.browsers npx playwright install chromium-headless-shell`로 스킬 폴더에 받는다).
import { chromium } from 'playwright';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const LOCAL = join(HERE, '..', '..', 'local'); // 회사·개인 설정(gitignore)
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const REMOTES_FILE = process.env.CAPTURE_REMOTES ?? join(LOCAL, 'remotes.json');
const REMOTES = existsSync(REMOTES_FILE) ? JSON.parse(readFileSync(REMOTES_FILE, 'utf8')).remotes : {};
const remoteOf = url => { try { return REMOTES[new URL(url).origin] ? new URL(url).origin : null; } catch { return null; } };
const storagePath = origin => join(LOCAL, '.auth', `${REMOTES[origin].auth}.json`);

// networkidle은 본문을 끝까지 안 읽는 응답(예: 401)이나 폴링이 있으면 오지 않는다. 상한만큼만 기다리고 경고 한 줄 뒤 그대로 찍는다.
const IDLE_MS = 5000;
const WAIT_MS = 30000;
const idle = (page, label) => page.waitForLoadState('networkidle', { timeout: IDLE_MS }).catch(() => console.warn(`경고: ${label} networkidle ${IDLE_MS}ms 넘음, 그대로 진행`));
// load 뒤 글꼴과 레이아웃이 자리 잡을 때까지: fonts.ready + 그림 두 장(rAF 2회).
const steady = page => page.evaluate(() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))));

async function launch(headless = true) {
  const channel = process.env.CAPTURE_CHANNEL ?? 'chrome';
  // CAPTURE_HOST_RULES: Chrome --host-resolver-rules 값(외부 도메인 막기·다른 주소로 돌리기, reference.md). selftest는 다른 호스트명을 127.0.0.1로 돌린다.
  const hostRules = process.env.CAPTURE_HOST_RULES ? [`--host-resolver-rules=${process.env.CAPTURE_HOST_RULES}`] : [];
  return chromium.launch({ headless, args: hostRules, ...(channel === 'chromium' ? {} : { channel }) });
}

// owner가 dev에 한 번 로그인해 세션 쿠키를 local/.auth/에 둔다(비밀번호는 저장하지 않는다. 쿠키만, 파일 권한 600).
if (opt('--save-auth')) {
  const origin = remoteOf(opt('--save-auth'));
  if (!origin) { console.error(`remotes.json에 없는 주소: ${opt('--save-auth')}`); process.exit(2); }
  const browser = await launch(false);
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(origin + REMOTES[origin].login_start);
  console.log('열린 창에서 로그인하세요. 앱 화면으로 돌아오면 저장합니다(10분 기다림).');
  await page.waitForURL(u => u.origin === origin && !/\/(login|oauth2)/.test(u.pathname), { timeout: 600000 });
  await idle(page, 'save-auth');
  mkdirSync(join(LOCAL, '.auth'), { recursive: true });
  await context.storageState({ path: storagePath(origin) });
  chmodSync(storagePath(origin), 0o600);
  await browser.close();
  console.log(`저장: ${storagePath(origin)}`);
  process.exit(0);
}

const configPath = args[0];
const out = opt('--out');
if (!configPath || !out) { console.error('사용: node capture.mjs <screens.json> --out <폴더> [--only before|after] | --save-auth <dev 주소>'); process.exit(2); }
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const sides = opt('--only') ? [opt('--only')] : ['before', 'after'];
// 창은 prefers-reduced-motion: reduce로 연다. JS 애니메이션(차트 진입 등)이 그래도 돌면 --settle-ms만큼 찍기 직전에 더 기다린다(ui-ux-polish capture와 같은 이름).
const SETTLE_MS = Number(opt('--settle-ms') ?? 0);
if (!(SETTLE_MS >= 0)) { console.error(`--settle-ms는 0 이상 숫자: ${opt('--settle-ms')}`); process.exit(2); }
const HEIGHT = { 1440: 900, 390: 844 };
const FREEZE_CSS = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}';

// 화면이 어느 앱 주소를 쓰는지: apps.<app>.<side> 또는 한 앱이면 base_url_<side>. after는 로컬만, before는 로컬 또는 remotes.json의 출처.
function baseUrl(screen, side) {
  const url = screen.app ? config.apps?.[screen.app]?.[side] : config[`base_url_${side}`];
  if (!url) throw new Error(`주소 없음: ${screen.id} ${side} (app=${screen.app ?? '-'})`);
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url);
  const remote = side === 'before' && remoteOf(url) && new URL(url).pathname === '/';
  if (!local && !remote) throw new Error(side === 'before' ? `로컬이나 remotes.json 주소만: ${url}` : `after는 로컬 주소만: ${url}`);
  return url.replace(/\/$/, '');
}

// 로컬: 시험(fixture) 로그인. start 주소로 가면 fixture가 계정 링크(?fixture_account=<계정>)를 보인다. 그 링크를 누르고 앱으로 돌아올 때까지 기다린다.
// 원격(dev): 저장한 세션(.auth)으로 start에 가면 SSO로 바로 돌아온다. 로그인 화면에 머물면 세션이 끝난 것이라 멈춘다.
async function login(page, base, name) {
  const how = config.logins?.[name];
  if (!how) throw new Error(`login 설정 없음: ${name}`);
  const origin = remoteOf(base);
  if (origin) {
    await page.goto(origin + REMOTES[origin].login_start);
    try { await page.waitForURL(u => u.origin === origin && !/\/(login|oauth2)/.test(u.pathname), { timeout: 20000 }); }
    catch { throw new Error(`dev 세션 끝남(${page.url().split('?')[0]}): owner가 node capture.mjs --save-auth ${origin} 로 다시 로그인`); }
    await idle(page, `login ${name}`);
    return;
  }
  await page.goto(base + how.start);
  await page.locator(`a[href*="fixture_account=${encodeURIComponent(how.account)}"]`).first().click();
  await page.waitForURL(url => url.href.startsWith(base), { timeout: 30000 });
  await idle(page, `login ${name}`);
}

// actions 한 걸음: {"fill": [선택자, 값]} | {"click": 선택자} | {"text": [선택자, 예시 값]} | {"wait": ms}
// text: 맞는 요소 모두의 글자를 예시 값으로 바꾼다(dev·로컬 데이터가 달라 생기는 차이를 줄일 때).
// click 대상이 이 쪽에 없거나 누를 수 없으면(before에 없는 버튼 등) 전체를 멈추지 않고 경고 뒤 그대로 진행한다(wait와 같은 방식).
const click = (page, selector, label) => page.locator(selector).first().click({ timeout: WAIT_MS }).catch(() => console.warn(`경고: ${label} click "${selector}" 실패, 그대로 진행`));
async function act(page, step, label) {
  if (step.fill) await page.locator(step.fill[0]).first().fill(String(step.fill[1]));
  else if (step.text) await page.locator(step.text[0]).evaluateAll((els, v) => els.forEach(el => { el.textContent = v; }), String(step.text[1]));
  else if (step.click) await click(page, step.click, label);
  else if (typeof step.wait === 'number') await page.waitForTimeout(step.wait);
  else throw new Error(`모르는 동작: ${JSON.stringify(step)}`);
}

// fullPage: 창을 내용 높이만큼 키워 문서와 안쪽 스크롤 상자(관리자 웹 main 등)가 더 스크롤되지 않게 한다. 창 높이에 묶인 상자는 이것만으로 풀린다.
// 높이는 스크롤 상자의 남은 길이와 요소 아래 끝(css로 스크롤을 풀어 바깥으로 넘친 내용) 중 큰 값으로 잰다. 입력·클릭으로 내려간 스크롤은 재기 전·찍기 전에 맨 위로 되돌린다.
const MAX_HEIGHT = 20000;
async function growToContent(page, width) {
  const top = () => page.evaluate(() => { for (const el of [document.scrollingElement, ...document.querySelectorAll('*')]) if (el && el.scrollTop) el.scrollTop = 0; });
  for (let i = 0; i < 5; i++) {
    await top();
    const extra = await page.evaluate(() => {
      const all = [...document.querySelectorAll('body *')];
      const scroll = all.filter(el => /(auto|scroll)/.test(getComputedStyle(el).overflowY)).map(el => el.scrollHeight - el.clientHeight);
      const bottom = Math.max(0, ...all.map(el => el.getBoundingClientRect().bottom)) - innerHeight;
      return Math.ceil(Math.max(0, document.scrollingElement.scrollHeight - innerHeight, bottom, ...scroll));
    });
    const height = Math.min(MAX_HEIGHT, page.viewportSize().height + extra);
    if (extra <= 1 || height === page.viewportSize().height) break;
    await page.setViewportSize({ width, height });
    await steady(page);
  }
  await top();
  // 키운 창의 새 프레임이 나오기 전에 찍으면 아래 끝에 페이지 맨 위가 이어 찍혔다(#106-4, 6회 중 1회). rAF 두 번 기다린다.
  await steady(page);
}

const browser = await launch();
const contexts = new Map(); // side|app|login|width|height → 페이지 (로그인은 한 번)
try {
  for (const side of sides) {
    mkdirSync(join(out, side), { recursive: true });
    for (const screen of config.screens) {
      const width = screen.width ?? 1440;
      // height는 창을 처음부터 그 높이로 연다. 불러온 뒤 창을 키우면 100vh 레이아웃이 옛 높이로 남아 아래가 이어 찍힐 수 있다(#27).
      const height = screen.height ?? HEIGHT[width] ?? 900;
      const base = baseUrl(screen, side);
      const key = [side, base, screen.login ?? '', width, height].join('|');
      if (!contexts.has(key)) {
        const origin = remoteOf(base);
        let storageState;
        if (origin && screen.login) {
          storageState = storagePath(origin);
          if (!existsSync(storageState)) throw new Error(`dev 세션 파일 없음: owner가 node ${join(HERE, 'capture.mjs')} --save-auth ${origin} 로 한 번 로그인`);
        }
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul', storageState });
        // 원격 앱에는 읽기(GET·HEAD)만 보낸다. 견적처럼 POST로 읽는 API가 생기면 막혀서 화면이 비므로 그때 remotes.json에 예외를 둔다.
        if (origin) await context.route(r => new URL(r).origin === origin, route => (['GET', 'HEAD'].includes(route.request().method()) ? route.continue() : route.abort('blockedbyclient')));
        const page = await context.newPage();
        if (config.freeze_time) await page.clock.setFixedTime(new Date(config.freeze_time));
        if (screen.login) await login(page, base, screen.login);
        // warmup: 첫 진입에 세션·자동 로그인을 확인하며 빈 화면을 그리는 앱용. 창마다 첫 화면 전에 한 번 열고 네트워크가 잠잠해질 때까지 기다린다(#26).
        if (config.warmup) { await page.goto(base + (config.warmup === true ? '/' : config.warmup), { waitUntil: 'load' }).catch(x => console.warn(`경고: ${side} warmup 열기 실패(${x.message.split('\n')[0]}), 그대로 진행`)); await idle(page, `${side} warmup`); }
        contexts.set(key, page);
      }
      const page = contexts.get(key);
      // routes: {"/api/경로": "응답.json"}(screens.json 기준 경로). 로컬 앱 출처의 그 경로 요청에만 파일 내용으로 답하고, 화면을 찍은 뒤 푼다.
      const routes = screen.routes && !remoteOf(base) ? screen.routes : null;
      const stub = route => route.fulfill({ status: 200, contentType: 'application/json', path: resolve(dirname(configPath), routes[new URL(route.request().url()).pathname]) });
      const stubbed = u => u.origin === new URL(base).origin && Object.hasOwn(routes, u.pathname);
      if (routes) await page.route(stubbed, stub);
      else if (screen.routes) console.warn(`경고: ${side} ${screen.id} 원격 주소라 routes 무시`);
      // cookies: 첫 그림 전에 로그인 표시 쿠키를 봐야 하는 앱(SSO로 넘기는 앱)용. domain·url이 없으면 이 쪽 앱 주소에 붙인다. 같은 창의 뒤 화면에도 남는다.
      if (screen.cookies) await page.context().addCookies(screen.cookies.map(c => (c.domain || c.url ? c : { ...c, url: base })));
      const res = await page.goto(base + (screen[`url_${side}`] ?? screen.url), { waitUntil: 'load' });
      if (res && res.status() >= 400) { if (routes) await page.unroute(stubbed, stub); console.log(`${side} ${screen.id} 건너뜀: ${res.status()} (없는 화면이면 비교에서 새로·없어짐)`); continue; }
      await steady(page);
      await page.addStyleTag({ content: FREEZE_CSS });
      if (screen.css) await page.addStyleTag({ content: screen.css });
      for (const selector of screen.click ?? []) await click(page, selector, `${side} ${screen.id}`); // 창·탭을 연 상태를 찍을 때
      for (const step of screen.actions ?? []) await act(page, step, `${side} ${screen.id}`); // 적은 순서대로 입력·클릭·기다림
      if (typeof screen.wait === 'number') await page.waitForTimeout(screen.wait);
      else if (screen.wait === 'networkidle') await idle(page, `${side} ${screen.id}`);
      // 선택자가 이 쪽에 없으면(after에만 있는 글자 등) 전체를 멈추지 않고 경고 뒤 그대로 찍는다.
      else if (screen.wait) await page.waitForSelector(screen.wait, { timeout: WAIT_MS }).catch(() => console.warn(`경고: ${side} ${screen.id} wait "${screen.wait}" ${WAIT_MS}ms 넘음, 그대로 찍음`));
      if (SETTLE_MS) await page.waitForTimeout(SETTLE_MS);
      await steady(page);
      const file = resolve(out, side, `${screen.id}.png`);
      const viewport = page.viewportSize();
      if (screen.fullPage) await growToContent(page, width);
      const target = screen.clip ? page.locator(screen.clip).first() : page;
      await target.screenshot({ path: file, animations: 'disabled', caret: 'hide' });
      const doc = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, vp: innerWidth, scale: devicePixelRatio }));
      const png = readFileSync(file); // PNG 머리: 폭·높이가 16·20번째 바이트
      const size = `png ${png.readUInt32BE(16)}x${png.readUInt32BE(20)} doc ${doc.w}x${doc.h} vp ${doc.vp} scale ${doc.scale}`;
      // mask: 비교에서 뺄 영역(dev·로컬 데이터가 다른 곳)의 상자를 캡처 기준 좌표로 적어 둔다. compare.mjs가 두 쪽 상자를 합쳐 두 캡처에 같은 색으로 칠한다.
      if (screen.mask?.length) {
        const origin = screen.clip ? await target.boundingBox() : { x: 0, y: 0 };
        const boxes = [];
        for (const selector of screen.mask) for (const el of await page.locator(selector).all()) {
          const b = await el.boundingBox();
          if (b) boxes.push({ x: Math.floor(b.x - origin.x), y: Math.floor(b.y - origin.y), w: Math.ceil(b.width) + 1, h: Math.ceil(b.height) + 1 });
        }
        mkdirSync(join(out, 'mask'), { recursive: true });
        writeFileSync(join(out, 'mask', `${side}-${screen.id}.json`), JSON.stringify(boxes));
      }
      if (screen.fullPage) await page.setViewportSize(viewport); // 같은 창을 다음 화면이 다시 쓴다
      if (routes) await page.unroute(stubbed, stub);
      console.log(`${side} ${screen.id} ← ${base}${screen[`url_${side}`] ?? screen.url} | ${size}`);
    }
  }
} finally {
  await browser.close();
}
