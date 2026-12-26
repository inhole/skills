# 확인 기록

`SKILL.md` 1·2·3·4절 규칙의 근거다. 2026-12-20 본문을 짧게 줄이면서 옛 본문(c9e9c7c)을 날짜·수치와 함께 그대로 옮겼다. 규칙은 `SKILL.md`가 우선이고, 여기 절 번호는 옛 번호다(옛 1절 = 지금 2절 준비 확인, 옛 2절 앞부분 = 지금 1절, 옛 4절 = 지금 4절과 `scripts/check-shot.mjs`).

## 옛 1. 드롭다운·메뉴·툴팁·확인 창은 애니메이션이 끝날 때까지 기다렸다 찍는다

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

## 옛 2. 1440 폭 맞춤과 캡처 여백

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

## 옛 3. 휴대폰 폭(예: 390)은 캡처하는 라운드마다 다시 맞춘다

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

## 옛 4. 찍은 뒤 그림을 열어 확인한다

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

## 2026-12-20 실측 (2라운드, Ego Lite, 「디벨로퍼6」 프로필)

- 뒤 탭: 같은 작업 공간에서 `task.newPage()`로 연 탭이 앞에 와도 뒤 탭의 `visibilityState`는 `visible`, `requestAnimationFrame`이 돌고 캡처·조건 대기도 됐다. CDP 창 최소화는 적용되지 않았다(`windowState`가 `maximized` 그대로). 그래서 `hidden` 상태의 캡처 멈춤은 재현하지 못했다. 안내(`long-capture.md`)는 원문 근거로만 둔다.
- 지연 이미지: 창 밖 `loading="lazy"` 이미지는 0.5초 기다려도 요청되지 않았고, `loading="eager"`로 바꾸자 1.5초(서버 지연) 뒤 받아졌다. 그 뒤 창을 키워 바로 찍어도 이미지가 있었다.
- 16384 한계: 1440×16000은 찍힘, 1440×20000은 `screenshot`·CDP `captureBeyondViewport` 모두 「Unable to capture screenshot」. 높이 10000으로 맞추고 `scrollTo`로 두 장 찍어 이으면 맞다.
- 긴 그림 열기: 1440×6000 그림을 Read로 열면 618×2576으로 줄어 보였다(14px 글자가 겨우 읽힘).
- 배율 프로필 `mobile: true`(R-H3): 사이트 배율 80% 로컬 페이지에서 1440·dsf 1·`mobile: true`가 `[1440, 1]`, 그림 1440×900, 타일 없음. 덮는 스크롤바가 오른쪽 끝에 그려지고, 좌표 클릭은 ×0.8로 어긋났다(`zoom-profile.md` 대처 0). 127.0.0.1에 맞춘 90% 배율은 이 작업 공간에서 적용되지 않아(배율 1) localhost의 80%로 쟀다.
- 리뷰 반영(2026-12-20): `mobile: true` + 1440에서 문서가 2400 폭으로 넘치면 `innerWidth` 2400·그림 2400×1500(`mobile: false`면 1440×900). 나눠 찍기는 17000px 문서에서 마지막 구간 겹침(3000px)을 잘라 1440×17000으로 이었다. `mask.js` `frames`는 창 아래(1200px) 다른 출처 iframe도 센다(evals `PI-frames` 2).
- 가림 허용 목록·늦은 데이터(2026-12-24, 배율 100% 로컬 화면): 이름·금액을 둔 자리 가운데 표 칸·행 머리·입력 칸·선택 칸·깨진 이미지 `alt`·`role` 표·`dd`는 선택자 없이, `div` 표·카드·팝업·표 밖 입력 칸은 선택자로 가려졌다. 가린 뒤 새로 뜬 행, 다시 그려진 칸, 바뀐 팝업 문구를 인자 없는 재확인이 모두 셌다. CSS `::before` 글자는 남았다(evals `reviews`·`orders`).
- 가림 리뷰 반영(2026-12-24): 표 칸·상자 안 그림자 DOM과 같은 출처 iframe, `th`만 있는 묶음 행, `caption`도 가려졌고, 가린 뒤 새로고침·주소 바뀜은 오류, 맞는 곳 없는 선택자는 `missing`으로 나왔다. 닫힌 그림자 DOM은 표 칸 안이어도 남는다(evals `groups`·`member`).
- 타일 검사(2026-12-24): 점무늬·체크무늬·빈 달력·좌석 배치도처럼 가장자리가 무늬뿐인 정상 화면은 NG가 아니다. 폭 390에서 둘째 카드가 잘린 똑같은 스켈레톤 카드는 아직 NG가 날 수 있으니 그림을 열어 본다.
- 휴대폰 폭 타일(2026-12-26): 390 폭을 80%·90% 간격으로 되풀이한 그림은 오른쪽 조각이 78px·39px뿐이라 놓쳤다. 이제 가로는 간격의 10분의 1까지 본다. 무작위로 그린 정상 휴대폰 화면 240장(칸 1–5열)은 오탐 0.
- 배율 80% 대처 2(2026-12-24): `page.screenshot` 1800×1125(내용 1440×900), CDP `Page.captureScreenshot` 1440×900. 실제 타일 그림은 다시 나오지 않아, 보고된 간격(1152)으로 그린 그림으로 `check-shot.mjs`를 시험했다.
- 주소 확인(2026-12-24, 흉내 낸 로컬 앱): 준비 확인 뒤 0.15초·0.4초에 옛 화면으로 되돌리고 찍기 전에 0.6초를 두면, 찍기 전 확인은 통과하고 찍은 직후 확인이 잡아 그림을 지웠다. 바로 되돌리면 찍기 전에 멈췄고, 되돌리지 않으면 그림이 남았다.
- 쿠키 지우기(2026-12-24, 지어낸 `*.localhost` 호스트 셋): `Storage.clearDataForOrigin`이 `HttpOnly`를 포함해 그 호스트의 쿠키를 다른 포트 것까지 지웠고, 하위 호스트와 다른 호스트의 쿠키는 남았다.
