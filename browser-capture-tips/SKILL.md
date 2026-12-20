---
name: browser-capture-tips
description: ego-browser로 화면을 캡처·QA할 때 함께 읽는다. 1440·휴대폰 폭 맞춤(라운드마다 다시)과 캡처 여백, 찍기 전 준비 확인(애니메이션·웹 글꼴·지연 이미지·로딩 표시, 얼리기), 운영 화면 개인정보 가림, 동적 내용 고정, 배율 100% 아닌 프로필, 휴대폰 긴 캡처와 앱 셸, 찍은 뒤 확인 스크립트(폭·빈 그림·타일·반복 조각), 조작 함정(Radix pointerdown, time 입력 fill, 같은 이름 작업 공간, 터치 탭). ego-browser 원본 스킬은 고치지 않고 여기에 보충한다.
---

# 브라우저 캡처 보충

ego-browser 원본 스킬과 함께 읽는다. 아래 `<스킬>`은 이 폴더의 절대 경로다(ego 라운드는 다른 폴더에서 돈다). URL을 폭별로 찍기만 할 때는 ui-ux-polish `scripts/capture.mjs --viewports … --setup`이 배율 보정·얼리기·재시도를 이미 한다.

## 찍는 순서

한 라운드(`ego-browser nodejs` 한 번)에 이어서 한다.

1. **폭 맞추기**: 에뮬레이션으로 맞추고 `innerWidth`를 확인한다(1절, 휴대폰 3절).
2. **안정화**: 페이지를 연 뒤 CSS 움직임을 얼린다(2절).
3. **동작 → 준비 확인**: 동작을 다 한 뒤 글꼴·이미지·로딩 표시·열린 창을 조건 대기한다(2절).
4. **가리기**: 운영 데이터 화면이면 개인정보를 가린다(6절).
5. **찍기 → 확인**: `check-shot.mjs`로 확인하고 그림을 연다(4절).

| 이럴 때 | 볼 곳 |
|---|---|
| `devicePixelRatio`가 1 아님, 그림이 1600·2250 폭, 타일 그림 | `references/zoom-profile.md` |
| 휴대폰 폭(390)이 다음 라운드에서 데스크톱 폭으로 찍힘 | 3절 |
| 긴 페이지·fullPage 반복·시간 초과, 앱 셸, `PageUnresponsiveError` | `references/long-capture.md` |
| 선택 칸이 안 열림, time 입력, 작업 공간 이름, DOM 고친 뒤 멈춤, 터치 탭 | 5절, `references/interaction-pitfalls.md` |
| 빈 그림·흰 그림·위 일부만 그려짐 | 4절, `references/zoom-profile.md` 「raw CDP」 |
| 운영 화면에 이름·전화·이메일이 보임 | 6절 |
| 시계·캐러셀·쿠키 배너로 전후가 달라짐 | 7절 |

## 1. 폭 맞추기와 캡처 여백

- **폭은 창 크기(`Browser.setWindowBounds`)가 아니라 에뮬레이션으로 맞춘다.**
  ```js
  await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  ```
- **찍기 전에 폭을 확인한다.** `page.evaluate(() => [innerWidth, devicePixelRatio])`가 `[1440, 1]`이 아니면 다시 맞추고, 그래도 아니면 배율 프로필이다. 스크롤바를 숨기지 않은(2절) 전체 페이지 캡처는 1425로 나오는데 정상이다.
- **내용이 창보다 짧으면 아래가 빈 여백으로 찍힌다.** 높이를 작게 다시 맞추거나(예: `height: 600`), 내용 높이를 재서 `clip: { x: 0, y: 0, width: 1440, height: h }`로 자른다. 내용이 절대 위치면 `body` 높이가 0이므로 요소 아래 끝의 최댓값으로 잰다: `const h = await page.evaluate(() => Math.ceil([...document.body.querySelectorAll("*")].reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom + scrollY), 0)) || innerHeight)`. 디자인상 여백이면 그대로 둔다.
- **설정은 그 라운드에서만 남는다**(3절). 마치면 `Emulation.clearDeviceMetricsOverride`로 푼다.

## 2. 안정화와 찍기 전 준비 확인

열자마자 찍으면 반쯤 열린 메뉴, 대체 글꼴, 빈 이미지, 스켈레톤이 찍힌다. 고정 대기와 `networkidle`(지연 이미지를 못 잡음)은 쓰지 않는다.

```js
const fs = await import("node:fs");                       // top-level await가 있는 라운드에서는 require가 안 된다
const SK = "<스킬>/scripts";
const FREEZE = fs.readFileSync(`${SK}/freeze.js`, "utf8"), READY = fs.readFileSync(`${SK}/ready.js`, "utf8");
await page.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
await page.cdp("Emulation.setScrollbarsHidden", { hidden: true }).catch(() => {});
await page.goto(URL);
await page.evaluate(`(${FREEZE})()`);                     // 페이지를 옮길 때마다 다시
await page.click("@12");                                  // 동작(창·드롭다운 열기 등)
await page.waitForSelector("[role=dialog]");                // 연 요소가 나타날 때까지(늦게 뜨는 창, 역할 없는 메뉴면 그 선택자)
const ready = async () => {
  await page.evaluate(`window.__captureReady = ${READY}`);
  await page.waitForFunction(() => window.__captureReady().ready, undefined, { timeout: 10000 })
    .catch(() => {});
  const r = await page.evaluate(() => window.__captureReady());
  if (!r.ready) console.log("멈추지 않음:", r.waiting);
  if (r.broken.length) console.log("깨진 이미지:", r.broken);     // 보고에 적는다
};
await ready();
await page.screenshot({ path: "/abs/shot.png" });
```

- `freeze.js`는 CSS 애니메이션·전환·커서·스크롤바를 끈다. JS 애니메이션은 못 끄므로 준비 확인도 한다(얼리기만 하면 JS 페이드 메뉴가 반투명으로 찍힘, evals). 움직임 자체를 보이는 캡처(로딩 시안)는 얼리지 않는다.
- `ready.js`는 창 안의 웹 글꼴, 이미지, `aria-busy`·값 없는 진도 막대·스켈레톤·스피너, 열린 창·메뉴·툴팁의 애니메이션 끝과 불투명도 1을 본다. 창이 나타나기를 기다리지는 않으므로 동작 뒤 `waitForSelector`를 먼저 한다.
- **긴 캡처는 창 높이를 키운 뒤 `ready()`를 다시 부른다**(그때 지연 이미지를 요청한다).
- 10초 안에 안 끝나면(회전 배너, 영상) 그대로 찍고 「멈추지 않음: <waiting>」을 보고한다. 의심되면 두 장 찍어 `check-shot.mjs a.png --same b.png`.
- 툴팁은 `hover()` → 대기 → 캡처를 이어서 한다(다른 곳을 누르면 닫힘).

## 3. 휴대폰 폭(예: 390)은 캡처하는 라운드마다 다시 맞춘다

라운드가 바뀌면 에뮬레이션이 풀린다. 폭 설정 → 동작 → 대기 → 폭 확인 → 캡처를 한 라운드에 넣거나, 캡처하는 라운드 첫머리에서 다시 맞춘다. 설정 뒤 스냅샷을 새로 떠서 ref를 쓴다.

```js
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.click("@12");
// ...2절 준비 확인...
const [w] = await page.evaluate(() => [innerWidth]);
if (w !== 390) throw new Error(`폭 ${w}, 390 아님`);   // 다시 맞추고 찍기
await page.screenshot({ path: "/abs/phone.png" });
```

- 배율 프로필이어도 휴대폰 폭은 환산 없이 390·dsf 1로 맞춘다(환산하면 312).
- 긴 페이지는 `fullPage`(첫 화면 반복) 대신 창 높이를 문서 높이로, 앱 셸은 가장 긴 스크롤 칸 높이로 키워 찍는다: `references/long-capture.md`.

## 4. 찍은 뒤 확인

캡처는 오류 없이 엉뚱한 그림을 내기도 한다. 찍은 파일마다 돌리고, 통과해도 그림을 열어 본다.

```sh
node <스킬>/scripts/check-shot.mjs shot.png --width 1440                 # 폭·빈 그림·흰 비율·아래 빈 배경
node <스킬>/scripts/check-shot.mjs shot.png --width 1440 --zoom 0.9 --height 900   # 배율 보정해 찍은 그림: 타일 판정 더함
node <스킬>/scripts/check-shot.mjs phone.png --width 390 --bands 844     # 휴대폰 긴 캡처: 첫 화면 반복 조각
```

NG면 원인을 고쳐 다시 찍는다(폭 → 1·3절, 빈 그림 → 대상을 화면에 들여오거나 raw CDP, 타일·반복 → references). 「확인」은 직접 본다: 아래 빈 배경(1절 여백, 디자인 여백이면 그대로 두고 보고), 긴 변이 2576px 넘는 그림(모델은 줄여 보므로 잘라서 연다, 8000px 넘으면 통째로 열지 않는다). 눈으로는 대상이 잘리지 않고 다 들어왔는지, 누른 행의 내용인지(배율 프로필), 가릴 칸이 모두 회색 상자인지(6절) 본다.

요소만 찍을 때는 찍는 라운드에서 화면에 들여온 뒤 그 자리에서 좌표를 재서 바로 자른다(다른 라운드 좌표나 화면 밖 `clip`은 흰 그림). 여러 요소 묶기·여백은 `references/element-capture.md`.

## 5. 조작 함정

Radix 선택 칸·탭(`pointerdown` 뒤 `click`), 실패 뒤 같은 이름 `createTaskSpace`, React time 입력 `fill`, 휴대폰 터치 탭은 `references/interaction-pitfalls.md`.

- **DOM을 고친 뒤 React 동작(클릭 등)을 이어 하면 창이 멈춘다.** 동작 전부 → DOM 고치기(시안 수정·6절 가림) → 바로 캡처. 고친 뒤에는 클릭·입력하지 않는다.

## 6. 개인정보 가림

운영·실데이터 화면을 찍으면 **기본으로 가린다**. 로컬·시험 데이터면 건너뛰고 「시험 데이터라 가리지 않음」이라고 보고한다.

```js
const MASK = fs.readFileSync(`${SK}/mask.js`, "utf8");
const SELECTORS = ["td:nth-child(2)", "td:nth-child(4)"];   // 이름·연락처 열: 화면을 보고 정한다
console.log(await page.evaluate(`(${MASK})(${JSON.stringify(SELECTORS)})`));   // { masked, left, frames }
await page.screenshot({ path: "/abs/shot.png" });
const after = await page.evaluate(`(${MASK})([])`);
if (after.masked || after.left) { fs.rmSync("/abs/shot.png"); throw new Error(`찍을 때 가리지 않은 것 ${after.masked + after.left}건`); }   // 지우고 다시 찍기
```

- 동작을 다 끝낸 뒤 찍기 직전에 가린다(5절). 다른 화면을 찍으려면 페이지를 다시 연다.
- 찍은 뒤 다시 부르면 그사이 나타난 것(늦게 온 행)을 가리며 센다. `masked`나 `left`가 0이 아니면 그림에 찍힌 것이니 지우고 다시 찍는다. `frames`(다른 출처 iframe)가 있으면 그 안은 못 가리니 그 영역을 잘라 내거나 찍지 않는다.
- 이름·연락처·주소처럼 아는 열은 선택자로 준다. 이름은 모양으로 못 찾는다. 나머지는 전화(띄어쓰기·점·+82 포함)·이메일·주민번호(하이픈 있는 것) 모양을 훑어 가린다. 열린 그림자 DOM과 같은 출처 iframe도 훑는다. 안전망이라 유선 번호 등은 놓친다. 금액·날짜는 그대로 둔다.
- 글자를 투명하게 하고 회색 상자로 덮어 배치를 지킨다(`display:none` 안 씀). 입력 칸 값도 덮는다. 가리지 않은 원본 그림은 남기지 않는다.

## 7. 동적 내용 고정

시계·「3분 전」·카운트다운·캐러셀·쿠키 배너가 전후 비교를 흔들면 숨기거나(자리 남김) 지우고(자리 없앰), 시각은 `Date`를 고정한다. 방법은 `references/dynamic-content.md`.

## 스킬 피드백

아래 중 하나면 작업은 그대로 계속하고, `$SKILL_FEEDBACK_FILE`(없으면 `~/.skill-feedback/inbox.md`, 폴더가 없으면 만듦)에 한 줄을 덧붙인다.
- 버그: 이 스킬의 안내가 틀렸거나 안내대로 해도 캡처가 잘못 나옴(ego-browser 원본에서 겪은 캡처 함정도 이 스킬 이름으로 적는다)
- 놓침: 이 스킬로 낸 캡처를 사용자가 고치거나 지적했고, 이 스킬이 잡았어야 하는 것임(요구 변경·취향 차이는 제외)

`- YYYY-MM-DD | browser-capture-tips | <유형> | <파일> | 증상 | 재현 | 고칠 방향`
유형은 `버그`·`놓침` 중 하나이고, 칸 안에는 `|`를 쓰지 않는다. 놓침이면 파일에 잡았어야 할 참조 파일(없으면 SKILL.md), 증상에 사용자가 고친 것, 재현에 나온 상황, 고칠 방향에 더할 항목을 적는다.
회사·개인 정보(사람·회사·저장소·화면 이름, 주소, 토큰)는 쓰지 않고 일반화해 적는다.

고칠 때는 `evals/README.md` 「피드백을 고칠 때」대로 재현 화면부터 더하고 전후 결과를 PR에 적는다.
