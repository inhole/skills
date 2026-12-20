---
name: browser-capture-tips
description: ego-browser로 화면을 캡처·QA할 때 함께 읽는다. 드롭다운·메뉴·툴팁·확인 창 애니메이션 대기, 1440·휴대폰 폭 맞춤(라운드마다 다시)과 캡처 여백, 배율 100% 아닌 프로필, 휴대폰 긴 캡처(fullPage 대신 창 높이), 안쪽 스크롤 영역(앱 셸) 긴 캡처, 휴대폰 터치 탭, 찍은 뒤 확인(폭·빈 화면·흰 영역·잘림), 확인한 함정 모음(네이티브 time 입력 fill, Radix 선택 칸·탭 pointerdown, 실패 뒤 같은 이름 작업 공간). ego-browser 원본 스킬은 고치지 않고 이 스킬에 보충한다.
---

# 브라우저 캡처 보충

ego-browser 스킬(원본)과 함께 읽는다. 원본은 설치할 때마다 덮어쓰므로 고치지 않고, 직접 겪은 캡처 함정은 여기에 모은다.

## 1. 드롭다운·메뉴·툴팁·확인 창은 애니메이션이 끝날 때까지 기다렸다 찍는다

- 열자마자 찍으면 펼쳐지는 애니메이션 중간(반투명·반쯤 열림)이나 닫힌 상태가 찍힌다. 요소가 나타나기만 기다리는 조건 대기(`waitForSelector`)로는 부족하다(나타난 직후 불투명도 약 0.06에서 찍힘, 2026-12-16 재현).
- ego-browser 원본 안내대로 `waitForTimeout()`(고정 대기)은 쓰지 않는다. 열린 요소(예: `[role=dialog]`, `[role=listbox]`, `[role=menu]`, `[role=tooltip]`)가 나타난 뒤 `waitForFunction()`으로 애니메이션이 끝나고 불투명도가 1이 될 때까지 기다린다.
- 툴팁은 `hover()`로 연다. 같은 라운드에서 다른 곳을 클릭·이동하면 닫히므로 hover → 대기 → 캡처를 이어서 한다.

```js
const SEL = "[role=dialog]";                   // 열린 요소
await page.click("@12");                       // 창·드롭다운 열기
await page.waitForSelector(SEL);
await page.waitForFunction((sel) => {
  const el = document.querySelector(sel);
  return el && el.getAnimations({ subtree: true }).every((a) => a.playState !== "running")
    && getComputedStyle(el).opacity === "1";
}, SEL, { timeout: 5000 });
await page.screenshot({ path: "/abs/dialog.png" });
```

## 2. 1440 폭 맞춤과 캡처 여백

2026-12-15 Ego Lite(macOS, 화면 1920)에서 로컬 테스트 페이지로 재현해 확인했다.

- **창 크기 조정으로는 폭이 안 바뀐다.** `Browser.setWindowBounds`로 창을 1440으로 줄여도 `innerWidth`는 1920 그대로였고 캡처도 1920×940으로 나왔다. 폭은 에뮬레이션으로 맞춘다.
  ```js
  await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  ```
- **찍기 전에 폭을 확인한다.** `page.evaluate(() => [innerWidth, devicePixelRatio])`가 `[1440, 1]`이 아니면 다시 맞춘다. 캡처 그림 폭도 확인한다(화면 캡처는 1440, 전체 페이지 캡처는 세로 스크롤바 폭만큼 좁은 1425로 나온다. 둘 다 정상).
- **내용이 창보다 짧으면 아래가 빈 여백으로 찍힌다.** 높이 900으로 맞춘 뒤 내용이 300px인 페이지를 전체 페이지로 찍으면 1440×900이 나오고 아래 600px이 배경색이다. 문서 높이가 창 높이보다 작아지지 않기 때문이다. 우회법(둘 다 같은 페이지에서 내용 높이 300으로 찍히는 것을 확인함):
  - 높이를 작게 다시 맞추고 찍는다(예: `height: 600`, design-mockup 방식). 전체 페이지 캡처는 내용만큼 길어진다.
  - 또는 내용 높이를 재서 그만큼만 자른다. `const h = await page.evaluate(() => document.body.getBoundingClientRect().height)` 뒤 `page.screenshot({ path, clip: { x: 0, y: 0, width: 1440, height: Math.ceil(h) } })`.
  - 원래 디자인상 여백(가운데 정렬 고정 폭, 빈 화면)이면 그대로 둔다.
- **설정은 그 라운드 안에서만 남는다.** 같은 라운드에서는 클릭·페이지 이동 뒤에도 유지되지만, 다음 라운드(`ego-browser nodejs` 한 번 실행)가 시작되면 풀려 원래 폭(예: 1920)으로 돌아간다(3절). 같은 라운드에서 캡처를 마쳤으면 `Emulation.clearDeviceMetricsOverride`로 풀어 사용자 화면을 되돌린다.
- 자른 캡처의 배율 어긋남은 artifact report `reference.md`의 안내를 따른다(배율 100%로 되돌리거나 요소 기준 clip).

### 브라우저 배율이 100%가 아닌 프로필

로그인된 실제 프로필(사이트 배율 90%·80%로 저장됨)로 연 관리자 페이지에서 하루에 네 번 보고됐다(2026-12-17 스킬 피드백, 이 절의 수치는 그 보고 기준). 같은 설정이 로컬 페이지에서는 1440으로 맞았다.

- **증상:** 1440 에뮬레이션을 걸어도 `innerWidth`가 1600(90%)·1800(80%)·1614로 남고 `devicePixelRatio`가 0.9·0.8이다. 캡처는 1440이 아니라 약 1/배율 배 넓은 그림(80%에서 2250 폭)이고, 페이지 좌표 `clip`·배율 환산 자르기 모두 엉뚱한 곳을 찍는다. 단축키 `Meta+0`·`ControlOrMeta+0`으로 배율이 안 돌아오고, CDP `Page.captureScreenshot`의 `clip`은 효과가 없거나 시간 초과였다.
- **먼저 잰다.** 폭을 맞춘 뒤 `page.evaluate(() => [innerWidth, devicePixelRatio])`가 `[1440, 1]`이 아니면 배율이 걸린 프로필이다. 배율 = `devicePixelRatio`(에뮬레이션 `deviceScaleFactor` 1 기준).
  - **대상 사이트로 이동한 뒤 잰다.** 사이트 배율은 사이트마다 저장되므로 새 작업 공간 첫 탭(빈 페이지)에서 재면 1이 나와 보정이 빠지고 1440 대신 1800 폭으로 찍힌다(80% 프로필). `goto`로 대상 사이트를 연 뒤 잰다.
  - **라운드 첫머리에 한 번만 재서 변수로 쓴다.** 보정(대처 2)을 건 뒤 다시 재면 `devicePixelRatio`가 1로 나오고, 그 값으로 다시 맞추면 두 번째 화면부터 확대된 그림이 나온다. 화면마다 폭을 맞추는 함수(`fit()` 등)는 처음 잰 배율 변수를 받아 쓰고, 그 안에서 다시 재지 않는다.
    ```js
    await page.goto(URL);                                         // 대상 사이트 먼저
    await page.cdp("Emulation.clearDeviceMetricsOverride");
    const ZOOM = await page.evaluate(() => devicePixelRatio);     // 라운드에 한 번
    const fit = (w, h) => page.cdp("Emulation.setDeviceMetricsOverride",
      { width: Math.round(w * ZOOM), height: Math.round(h * ZOOM), deviceScaleFactor: 1 / ZOOM, mobile: false });
    ```
- **대처 1(먼저):** 배율 100%인 프로필(또는 그 사이트 배율을 100%로 되돌린 프로필)에서 찍는다. 로그인이 필요하면 사용자에게 그 사이트 배율을 100%로 되돌려 달라고 한다.
- **대처 2:** 폭을 `1440×배율`(90%면 1296, 80%면 1152), `deviceScaleFactor`를 `1/배율`로 주면 `innerWidth`가 1440이 되어 배치는 1440으로 나온다. 그래도 그림은 더 넓게(90%에서 1600 폭, 내용은 약 89% 크기로 왼쪽 위에 그려지고 오른쪽·아래는 빈 채) 나오므로, 그림을 열어 내용이 그려진 영역만 픽셀 단위로 잘라 1440 폭으로 줄인다.
  ```sh
  magick shot.png -crop <그려진 폭>x<그려진 높이>+0+0 +repage cropped.png   # 그림을 열어 잰 픽셀 값
  sips -Z 1440 cropped.png --out shot-1440.png                               # 긴 변 기준이라 세로가 길면 --resampleWidth 1440
  ```
  - **폭은 수치로 확인한다.** 보정 뒤 그림 폭은 1440이 아니므로 그림 폭 대신 `page.evaluate(() => [innerWidth, document.documentElement.scrollWidth, document.documentElement.clientWidth])`로 배치 폭을 본다(가로 넘침이 없으면 `scrollWidth`와 `clientWidth`가 같다).
  - **모든 폭(1440 포함)에서 타일 그림을 확인한다.** 보정 뒤 CDP `Page.captureScreenshot`(`fromSurface`)이 화면을 (폭×배율) 간격으로 가로·세로 되풀이한 타일 그림을 냈다. 800·1024에서 먼저 보고됐고(2026-12-19), 90% 프로필 1440 폭에서 창 높이를 문서 높이로 키워 찍을 때도 같은 라운드의 화면 몇 개만 섞여 나왔다(2026-12-20 스킬 피드백 보고 기준). 찍을 때마다 확인한다: 가로는 왼쪽 영역과 (폭×배율) 지점 영역, 세로는 위 80행과 (높이×배율) 지점 80행을 비교해 같으면 타일 그림이다.
    ```sh
    Z=0.9; W=1440; H=$(sips -g pixelHeight shot.png | awk '/pixelHeight/{print $2}')   # H는 찍을 때 준 높이(그림 높이가 더 크면 그 값)
    X=$(printf %.0f "$(echo "$W*$Z" | bc)"); Y=$(printf %.0f "$(echo "$H*$Z" | bc)")
    magick shot.png -crop 200x80+0+0 +repage a.png; magick shot.png -crop 200x80+${X}+0 +repage b.png
    magick compare -metric AE a.png b.png null: 2>&1   # 0이면 가로 타일
    magick shot.png -crop ${X}x80+0+0 +repage c.png; magick shot.png -crop ${X}x80+0+${Y} +repage d.png
    magick compare -metric AE c.png d.png null: 2>&1   # 0이면 세로 타일(Y가 그림 높이보다 크면 비교 안 함)
    ```
    타일 그림이면 왼쪽 위 한 칸((폭×배율)×(높이×배율), 1440·90%면 1296×(0.9×높이))이 온전한 한 장이다. 그 영역만 잘라 폭으로 키운다(하얀 칸이 아니라 내용이 다 들어왔는지 열어 본다). 안 되면 대처 1(배율 100% 프로필)로 찍는다.
    ```sh
    magick shot.png -crop ${X}x${Y}+0+0 +repage tile.png && sips --resampleWidth $W tile.png --out shot-$W.png
    ```
- **클릭은 DOM으로 누른다.** 대처 2로 보정한 뒤 `page.click`·좌표 클릭이 위쪽으로 어긋나 화면 아래쪽에서 위 행을 눌렀다(2026-12-19 스킬 피드백 보고 기준). 배율 프로필에서는 `page.evaluate((sel) => document.querySelector(sel).click(), SEL)`이나 요소에 포커스를 준 뒤 키보드 Enter로 누르고, 누른 뒤 열린 화면을 다시 읽어 맞는 행이 열렸는지 확인한다.
- **clip 좌표 단위:** `screenshot({ clip })`·CDP `clip`은 CSS px(페이지 좌표)로 받는데, 배율이 걸리면 그림은 장치 px로 그려져 둘이 어긋난다. 배율이 걸린 프로필에서는 `clip`으로 자르지 말고, 찍은 그림을 열어 잰 픽셀 값으로 자른다(위 `magick`).
- **그림이 비거나 일부만 그려지면 raw CDP로 찍는다.** 배율 프로필에서 에뮬레이션 뒤 `page.screenshot`이 오류 없이 빈 그림(90%, 스크롤하며 찍을 때)이나 위 일부만 그리고 나머지가 흰 그림(80%, 위 160px만)을 낸다. 이때 CDP `Page.captureScreenshot`(`fromSurface: true`)은 에뮬레이션 폭(80%면 1152)으로 제대로 찍혔고, 그 그림을 1440 폭으로 키워 썼다. 이 CDP 호출이 시간 초과면 `page.cdp("Page.bringToFront")` 뒤 한 번 다시 찍는다(ego Page에는 `bringToFront()`가 없다). 찍은 뒤 흰 영역 비율을 본다(4절).
  ```js
  const fs = await import("node:fs");   // top-level await가 있는 라운드에서는 require가 안 된다
  const { data } = await page.cdp("Page.captureScreenshot", { format: "png", fromSurface: true });
  fs.writeFileSync("/abs/shot.png", Buffer.from(data, "base64"));   // 이어서 sips --resampleWidth 1440
  ```
- **끝내 폭이 안 맞으면** 폭 고정을 포기하고 화면 그대로 캡처하고, 보고에 「배율 N% 프로필, 1440 아님」이라고 적는다.

## 3. 휴대폰 폭(예: 390)은 캡처하는 라운드마다 다시 맞춘다

2026-12-16 Ego Lite(macOS)에서 로컬 테스트 페이지로 재현해 확인했다.

- **증상:** 390으로 맞추고 찍은 뒤, 다음 라운드에서 클릭하고 찍으면 데스크톱 폭으로 찍힌다. 클릭 때문이 아니라 라운드가 바뀌어 에뮬레이션이 풀린 것이다(새 라운드 시작 때 `innerWidth`가 이미 1920). 같은 라운드 안에서는 클릭·이동 뒤에도 390이 유지된다.
- **방법:** 폭 설정 → 동작(클릭·열기) → 대기 → 폭 확인 → 캡처를 한 라운드에 넣는다. 라운드를 나눠야 하면 캡처하는 라운드 첫머리에서 다시 맞춘다. 설정 뒤 페이지 배치가 바뀌므로 그 뒤에 스냅샷을 새로 떠서 ref를 쓴다.
  ```js
  await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.click("@12");
  // ...1절 대기...
  const [w] = await page.evaluate(() => [innerWidth]);
  if (w !== 390) throw new Error(`폭 ${w}, 390 아님`);   // 다시 맞추고 찍기
  await page.screenshot({ path: "/abs/phone.png" });
  ```
- **배율 프로필이어도 휴대폰 폭은 배율 환산 없이 390·`deviceScaleFactor` 1로 맞춘다.** `mobile: true` 에뮬레이션은 사이트 배율을 받지 않는다. 2절 대처 2(폭×배율, `1/배율`)를 휴대폰 폭에 그대로 쓰면 80% 프로필에서 `innerWidth`가 390이 아니라 312가 된다(2026-12-19 스킬 피드백 보고 기준). 위 코드 그대로 맞추고 `innerWidth`가 390인지 확인한다.
- **긴 페이지 전체는 fullPage 대신 창 높이를 문서 높이로 맞춰 화면 캡처한다.** 390·`mobile: true`에서 `screenshot({ fullPage: true })`는 오류 없이 첫 화면 높이 조각이 반복된 그림을 낸다. 문서 높이를 재서 에뮬레이션 높이를 그만큼 다시 맞춘 뒤 일반 화면 캡처로 찍는다.
  ```js
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: h, deviceScaleFactor: 1, mobile: true });
  await page.screenshot({ path: "/abs/phone-full.png" });   // fullPage 쓰지 않음
  ```
  높이를 바꾸면 `100vh` 요소가 늘어날 수 있으니 그림을 열어 확인한다(4절). 증상과 이 우회는 2026-12-17 스킬 피드백 보고 기준이다.
- **안쪽 스크롤 영역(앱 셸)은 문서 높이로 재지 않는다.** 틀이 `100dvh`이고 `main` 같은 안쪽 칸만 스크롤하는 화면(사이드바 + 본문 관리자 셸)은 `document.documentElement.scrollHeight`가 창 높이와 같다. 그래서 `fullPage`는 창 높이만 찍고, 문서 높이로 늘린 캡처는 아래가 잘리고, 페이지 좌표 `clip`은 창 아래를 흰색으로 찍는다(2026-12-18 로컬 앱 셸 페이지로 재현: fullPage 924 높이, 아래 방법 1936 높이로 끝까지). 폭과 관계없이(1440·390) 이렇게 한다.
  1. `overflow-y`가 `auto|scroll`이고 실제로 넘치는 요소 중 가장 긴 `scrollHeight + top`을 잰다(문서 높이와 큰 쪽). 그 칸은 `scrollTop = 0`으로 맞춘다.
  2. 에뮬레이션 높이를 그 값으로 키운다(틀이 `100dvh`라 칸이 같이 늘어난다).
  3. 키운 뒤 다시 재서 칸의 `scrollHeight`와 `clientHeight`가 같은지(더 넘치지 않는지) 보고, 일반 화면 캡처(또는 화면 좌표 `clip`)로 찍는다. `fullPage`는 쓰지 않는다.
  ```js
  const h = await page.evaluate(() => {
    let max = document.documentElement.scrollHeight;
    for (const el of document.querySelectorAll("*")) {
      if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY) || el.scrollHeight <= el.clientHeight) continue;
      el.scrollTop = 0;
      max = Math.max(max, el.scrollHeight + el.getBoundingClientRect().top + scrollY);
    }
    return Math.ceil(max);
  });
  const W = 1440, MOBILE = false;                            // 휴대폰이면 390, true
  await page.cdp("Emulation.setDeviceMetricsOverride", { width: W, height: h, deviceScaleFactor: 1, mobile: MOBILE });
  const still = await page.evaluate(() => [...document.querySelectorAll("*")].some((el) =>
    /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1));
  if (still) console.log("아직 넘치는 칸 있음: 본문 칸이면 높이를 다시 재서 맞추고, 작은 목록 칸이면 그대로 둔다");
  await page.screenshot({ path: "/abs/shell-full.png" });   // fullPage 쓰지 않음
  ```
- **휴대폰 에뮬레이션에서 사용자 제스처가 필요한 탭은 터치 이벤트로 보낸다.** `mobile: true`에서 `page.click`·`mouse.click`으로는 소리 있는 영상 `play()`처럼 사용자 제스처가 필요한 동작이 안 되고, `Input.dispatchTouchEvent` 탭은 됐다(2026-12-18 스킬 피드백 보고 기준). 좌표는 그 라운드에서 잰 화면 좌표(`getBoundingClientRect` 가운데)를 쓴다.
  ```js
  const pt = [{ x: 195, y: 420 }];
  await page.cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt });
  await page.cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  ```
- **캡처가 멈추면 한 번 다시 찍는다.** 에뮬레이션을 건 뒤 `screenshot()`이 가끔 `PageUnresponsiveError`(15초 안에 프레임 없음)로 실패한다(390에서 화면·clip 캡처를 번갈아 찍으면 두 번에 한 번꼴). 같은 라운드에서 같은 옵션으로 한 번 다시 찍으면 찍혔다. 두 번째도 실패하면 페이지 상태를 보고 멈춘다. CDP `Page.captureScreenshot`도 같다(2026-12-18: 실패·성공이 번갈아 나왔고, 실패 뒤 `Page.bringToFront` 하고 다시 찍으면 8번 모두 찍힘).
  - **옆 시트·다이얼로그를 연 뒤 멈추면 에뮬레이션을 풀고 찍는다.** 1440 에뮬레이션 중 목록 행을 눌러 옆 시트(상세 패널)를 열자 `screenshot`이 `PageUnresponsiveError`로 멈췄고, `bringToFront` 뒤 재시도·raw CDP `Page.captureScreenshot`도 시간 초과였다(2026-12-19 스킬 피드백 보고 기준). 이때는 `Emulation.clearDeviceMetricsOverride`로 풀고 페이지를 다시 열어(그 시트까지 다시 열고) 실제 창 폭으로 찍는다. 보고에 「에뮬레이션 없이 창 폭 N으로 찍음」이라고 적는다.
- **에뮬레이션 뒤 `fullPage`가 매번 시간 초과면 CDP로 찍는다.** (`fullPage`는 환경에 따라 창 높이만 찍거나, 첫 화면 조각을 반복하거나, 시간 초과로 실패한다. 어느 쪽이든 긴 캡처는 창 높이를 키운 일반 캡처나 아래 CDP로 찍는다.) 2026-12-18 Ego Lite에서 폭 에뮬레이션(1440·390) 뒤 `screenshot({ fullPage: true })`가 매번 15초 시간 초과였다(에뮬레이션 없이는 됨). `Page.captureScreenshot`에 `captureBeyondViewport: true`와 문서 크기 `clip`(`scale: 1`)을 주면 전체가 찍혔다(위 재시도 함께).

## 4. 찍은 뒤 그림을 열어 확인한다

캡처는 오류 없이 엉뚱한 그림을 내기도 한다. 찍은 파일마다 아래를 확인하고, 하나라도 틀리면 원인을 고쳐 다시 찍는다.

- **폭:** 그림 폭이 요청한 폭과 같다(`sips -g pixelWidth <파일>`). 1440 전체 페이지 캡처는 스크롤바 폭만큼 좁은 1425도 정상(2절). 휴대폰 캡처가 데스크톱 폭이면 3절.
- **배율:** 데스크톱 캡처면 찍기 전에 `devicePixelRatio`가 1인지 본다. 1이 아니거나 그림이 요청 폭보다 크게(1600·2250 등) 나오면 배율이 걸린 프로필이다(2절 「브라우저 배율이 100%가 아닌 프로필」).
- **배율 보정 폭:** 2절 대처 2로 보정해 찍었으면 그림 폭 대신 `innerWidth`·`scrollWidth`·`clientWidth`로 배치 폭을 확인하고, 1440을 포함한 모든 폭에서 타일 그림(왼쪽 영역과 (폭×배율) 지점 영역, 위 80행과 (높이×배율) 지점 80행이 같음)인지 본다(2절). 휴대폰 폭은 보정하지 않았는지(`innerWidth` 390, 312면 보정 탓) 본다(3절).
- **누른 대상:** 배율 프로필에서 행·단추를 눌러 연 화면이면 열린 내용이 누르려던 행의 것인지 본다(좌표 클릭 어긋남, 2절).
- **반복 조각:** 휴대폰 폭 긴 캡처에서 같은 첫 화면 조각이 세로로 되풀이되면 fullPage 탓이다(3절, 창 높이를 문서 높이로 맞춰 다시 찍기).
- **아래가 흰색이거나 창 높이에서 끊김:** 긴 캡처가 창 높이(예: 900)에서 끝나거나 아래쪽이 흰색이면 안쪽 스크롤 영역을 의심한다(3절 「안쪽 스크롤 영역」).
- **흰 영역 비율:** 배율 프로필이나 에뮬레이션 뒤 찍은 그림은 흰 영역 비율을 잰다(예: `magick shot.png -fuzz 2% -fill black +opaque white -format "%[fx:mean]" info:`가 흰 비율, 0.9 넘으면 의심). 내용이 위 일부에만 있고 나머지가 흰색이면 2절 raw CDP로 다시 찍는다.
- **크기·빈 화면:** 파일이 아주 작거나(수 KB 이하) 열어 봤을 때 흰 화면이면 빈 캡처다. 화면 밖 요소를 `clip`(페이지 좌표)으로 찍으면 오류 없이 흰 그림(300×120에 약 0.7KB)이 나온다(2026-12-16 재현). `clip` 전에 그 요소를 화면에 들여온다.
- **대상이 다 들어왔는지:** 그림을 열어(Read) 찍으려던 요소가 잘리지 않고 다 들어왔는지 본다. 다른 화면에서 잰 좌표를 재쓰면 사이드바 접힘 같은 상태 차이로 어긋난다.

요소만 찍을 때는 ego-browser에 요소 캡처(`locator().screenshot()`)가 없으므로, 찍는 라운드에서 화면에 들여온 뒤 그 자리에서 좌표를 재서 바로 자른다.

```js
const SEL = "#target";
await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: "center" }), SEL);
const clip = await page.evaluate((sel) => {
  const b = document.querySelector(sel).getBoundingClientRect();
  return { x: b.x + scrollX, y: b.y + scrollY, width: b.width, height: b.height };   // 페이지 좌표
}, SEL);
await page.screenshot({ path: "/abs/target.png", clip });
```

## 5. 확인한 함정 모음

- **Radix 선택 칸(Select)·탭은 `click`만으로 안 열리거나 안 바뀐다.** Radix는 `pointerdown`에서 열고 바꾸므로 `page.click`·DOM `click()`만 보내면 그대로다(관리자 필터 Select, 목록 화면 탭, 2026-12-20 스킬 피드백 보고 기준). `pointerdown`(마우스 왼쪽 단추) 뒤 `click`을 보내고, 열린 목록(`[role=listbox]`)이나 바뀐 탭(`[aria-selected=true]`)을 다시 읽어 확인한다.
  ```js
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerType: "mouse" }));
    el.click();
  }, "[role=combobox]");   // 탭이면 [role=tab] 중 누를 것
  ```
- **실패한 라운드가 남긴 작업 공간이 같은 이름 `createTaskSpace`를 막는다.** 캡처 시간 초과로 `ego-browser nodejs`가 exit 1로 끝난 뒤 같은 이름으로 `createTaskSpace`를 부르면 이름이 이미 쓰여 실패한다(`EGO_TASK_SPACE_NAME_IN_USE`, 2026-12-20 스킬 피드백 보고 기준). 실패 뒤에는 `useTaskSpace(같은 이름)`으로 이어 쓰거나(남은 탭·에뮬레이션은 새로 맞춘다), 이름을 바꿔(`… 2`) 새로 만든다. 다시 만들 일이 있는 스크립트는 ego-browser 원본의 `listTaskSpaces()`로 있으면 이어 쓰고 없을 때만 만든다.
- **`fill`이 `input[type=time]`(date 등 네이티브 입력)의 React 상태를 바꾸지 못한다.** 화면 값은 바뀌어도 상태는 그대로라 저장하면 옛 값이 간다(2026-12-18 React 18 제어 입력으로 재현: `fill` 뒤 입력값 14:30, 상태 09:00). `HTMLInputElement.prototype`의 value 네이티브 setter로 넣고 `input`·`change` 이벤트를 bubbles로 보낸 뒤, 화면의 상태 표시(또는 저장 결과)를 다시 읽어 반영됐는지 확인한다.
  ```js
  await page.evaluate(([sel, v]) => {
    const el = document.querySelector(sel);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, ["input[type=time]", "14:30"]);
  ```
- **DOM을 고친 뒤 React 동작(클릭 등)을 이어 하면 창이 멈춘다.** 코드 없이 「바뀐 뒤」 시안을 찍으려고 지급 창에서 칸 하나를 `remove()`하고 문구를 바꾼 뒤 「다음」을 누르자, 확인 단계로 넘어가지 않고 그 단계를 기다리는 `waitForFunction`이 5초 시간 초과로 끝났다(2026-12-18 React 관리자 웹 로컬 화면). 동작을 다 끝낸 뒤(「다음」까지 누르고 확인 단계가 뜬 뒤) DOM을 고치자 같은 창이 바로 찍혔다. 원인(React가 지운 노드를 다시 그리다 멈추는지, 클릭이 안 먹는지)은 확인 필요.
  - 순서: 동작(클릭·입력·이동) 전부 → DOM 고치기 → 바로 캡처. 고친 뒤에는 클릭·입력하지 않는다.
  - 한 창의 여러 단계를 찍으려면 단계마다 라운드를 새로 열어(페이지 다시 열기) 그 단계까지 동작한 뒤 고쳐 찍는다.
  - 이 방법 전체는 artifact `kinds/canvas/reference.md` 「「바뀐 뒤」 판」.

## 스킬 피드백

아래 중 하나면 작업은 그대로 계속하고, `$SKILL_FEEDBACK_FILE`(없으면 `~/.skill-feedback/inbox.md`, 폴더가 없으면 만듦)에 한 줄을 덧붙인다.
- 버그: 이 스킬의 안내가 틀렸거나 안내대로 해도 캡처가 잘못 나옴(ego-browser 원본에서 겪은 캡처 함정도 이 스킬 이름으로 적는다)
- 놓침: 이 스킬로 낸 캡처를 사용자가 고치거나 지적했고, 이 스킬이 잡았어야 하는 것임(요구 변경·취향 차이는 제외)

`- YYYY-MM-DD | browser-capture-tips | <유형> | <파일> | 증상 | 재현 | 고칠 방향`
유형은 `버그`·`놓침` 중 하나이고, 칸 안에는 `|`를 쓰지 않는다. 놓침이면 파일에 잡았어야 할 참조 파일(없으면 SKILL.md), 증상에 사용자가 고친 것, 재현에 나온 상황, 고칠 방향에 더할 항목을 적는다.
회사·개인 정보(사람·회사·저장소·화면 이름, 주소, 토큰)는 쓰지 않고 일반화해 적는다.
