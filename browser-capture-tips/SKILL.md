---
name: browser-capture-tips
description: ego-browser로 화면을 캡처·QA할 때 함께 읽는다. 드롭다운·메뉴·툴팁·확인 창 애니메이션 대기, 1440·휴대폰 폭 맞춤(라운드마다 다시)과 캡처 여백, 배율 100% 아닌 프로필, 휴대폰 긴 캡처(fullPage 대신 창 높이), 찍은 뒤 확인(폭·빈 화면·잘림), 확인한 함정 모음. ego-browser 원본 스킬은 고치지 않고 이 스킬에 보충한다.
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
- **대처 1(먼저):** 배율 100%인 프로필(또는 그 사이트 배율을 100%로 되돌린 프로필)에서 찍는다. 로그인이 필요하면 사용자에게 그 사이트 배율을 100%로 되돌려 달라고 한다.
- **대처 2:** 폭을 `1440×배율`(90%면 1296, 80%면 1152), `deviceScaleFactor`를 `1/배율`로 주면 `innerWidth`가 1440이 되어 배치는 1440으로 나온다. 그래도 그림은 더 넓게(90%에서 1600 폭, 내용은 약 89% 크기로 왼쪽 위에 그려지고 오른쪽·아래는 빈 채) 나오므로, 그림을 열어 내용이 그려진 영역만 픽셀 단위로 잘라 1440 폭으로 줄인다.
  ```sh
  magick shot.png -crop <그려진 폭>x<그려진 높이>+0+0 +repage cropped.png   # 그림을 열어 잰 픽셀 값
  sips -Z 1440 cropped.png --out shot-1440.png                               # 긴 변 기준이라 세로가 길면 --resampleWidth 1440
  ```
- **clip 좌표 단위:** `screenshot({ clip })`·CDP `clip`은 CSS px(페이지 좌표)로 받는데, 배율이 걸리면 그림은 장치 px로 그려져 둘이 어긋난다. 배율이 걸린 프로필에서는 `clip`으로 자르지 말고, 찍은 그림을 열어 잰 픽셀 값으로 자른다(위 `magick`).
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
- **긴 페이지 전체는 fullPage 대신 창 높이를 문서 높이로 맞춰 화면 캡처한다.** 390·`mobile: true`에서 `screenshot({ fullPage: true })`는 오류 없이 첫 화면 높이 조각이 반복된 그림을 낸다. 문서 높이를 재서 에뮬레이션 높이를 그만큼 다시 맞춘 뒤 일반 화면 캡처로 찍는다.
  ```js
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: h, deviceScaleFactor: 1, mobile: true });
  await page.screenshot({ path: "/abs/phone-full.png" });   // fullPage 쓰지 않음
  ```
  높이를 바꾸면 `100vh` 요소가 늘어날 수 있으니 그림을 열어 확인한다(4절). 증상과 이 우회는 2026-12-17 스킬 피드백 보고 기준이다.
- **캡처가 멈추면 한 번 다시 찍는다.** 에뮬레이션을 건 뒤 `screenshot()`이 가끔 `PageUnresponsiveError`(15초 안에 프레임 없음)로 실패한다(390에서 화면·clip 캡처를 번갈아 찍으면 두 번에 한 번꼴). 같은 라운드에서 같은 옵션으로 한 번 다시 찍으면 찍혔다. 두 번째도 실패하면 페이지 상태를 보고 멈춘다.

## 4. 찍은 뒤 그림을 열어 확인한다

캡처는 오류 없이 엉뚱한 그림을 내기도 한다. 찍은 파일마다 아래를 확인하고, 하나라도 틀리면 원인을 고쳐 다시 찍는다.

- **폭:** 그림 폭이 요청한 폭과 같다(`sips -g pixelWidth <파일>`). 1440 전체 페이지 캡처는 스크롤바 폭만큼 좁은 1425도 정상(2절). 휴대폰 캡처가 데스크톱 폭이면 3절.
- **배율:** 데스크톱 캡처면 찍기 전에 `devicePixelRatio`가 1인지 본다. 1이 아니거나 그림이 요청 폭보다 크게(1600·2250 등) 나오면 배율이 걸린 프로필이다(2절 「브라우저 배율이 100%가 아닌 프로필」).
- **반복 조각:** 휴대폰 폭 긴 캡처에서 같은 첫 화면 조각이 세로로 되풀이되면 fullPage 탓이다(3절, 창 높이를 문서 높이로 맞춰 다시 찍기).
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

## 스킬 피드백

아래 중 하나면 작업은 그대로 계속하고, `$SKILL_FEEDBACK_FILE`(없으면 `~/.skill-feedback/inbox.md`, 폴더가 없으면 만듦)에 한 줄을 덧붙인다.
- 버그: 이 스킬의 안내가 틀렸거나 안내대로 해도 캡처가 잘못 나옴(ego-browser 원본에서 겪은 캡처 함정도 이 스킬 이름으로 적는다)
- 놓침: 이 스킬로 낸 캡처를 사용자가 고치거나 지적했고, 이 스킬이 잡았어야 하는 것임(요구 변경·취향 차이는 제외)

`- YYYY-MM-DD | browser-capture-tips | <유형> | <파일> | 증상 | 재현 | 고칠 방향`
유형은 `버그`·`놓침` 중 하나이고, 칸 안에는 `|`를 쓰지 않는다. 놓침이면 파일에 잡았어야 할 참조 파일(없으면 SKILL.md), 증상에 사용자가 고친 것, 재현에 나온 상황, 고칠 방향에 더할 항목을 적는다.
회사·개인 정보(사람·회사·저장소·화면 이름, 주소, 토큰)는 쓰지 않고 일반화해 적는다.
