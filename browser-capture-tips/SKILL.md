---
name: browser-capture-tips
description: ego-browser로 화면을 캡처·QA할 때 함께 읽는다. 1440·휴대폰 폭 맞춤(라운드마다 다시)과 캡처 여백, 찍기 전 준비 확인(애니메이션·웹 글꼴·지연 이미지·로딩 표시, 얼리기, 숨겨진 탭), 운영 화면 개인정보 가림, 동적 내용 고정, 배율 100% 아닌 프로필, 휴대폰 긴 캡처와 앱 셸, 찍은 뒤 확인 스크립트(폭·빈 그림·타일·반복 조각)와 보고 한 줄, 조작 함정(Radix pointerdown, time 입력 fill, 같은 이름 작업 공간, 터치 탭). ego-browser 원본 스킬은 고치지 않고 여기에 보충한다.
---

# 브라우저 캡처 보충

ego-browser 원본 스킬과 함께 읽는다. `<스킬>`은 이 폴더의 절대 경로다(ego 라운드는 다른 폴더에서 돈다). URL을 폭별로 찍기만 할 때는 ui-ux-polish `scripts/capture.mjs --viewports … --setup`이 배율 보정·얼리기·재시도를 이미 한다. iframe이 있는 화면(비교판)이면 `--setup <스킬>/scripts/ready-setup.mjs`를 더한다(capture.mjs는 iframe 안을 기다리지 않는다). 10초 안에 준비가 안 되면 `setup failed`와 기다리던 것을 내고 멈춘다.

## 찍는 순서

한 라운드(`ego-browser nodejs` 한 번)에 이어서 한다.

- **계정 고정(라운드마다)**: 로그인 화면이면 시작 전에 프로필·계정을 정하고, 라운드마다 로그인 표시(머리의 이름·아이디)를 읽어 `scripts/account.mjs`로 첫 라운드 값과 맞춘다. 「계정 바뀜」·「계정 표시를 못 읽음」이면 찍지 말고 멈춰 사용자에게 알린다(같은 프로필을 다른 사람이 함께 쓰면 라운드 사이에 계정이 바뀐다).
  `const { checkAccount } = await import("file://<스킬>/scripts/account.mjs"); const a = checkAccount("/abs/<결과 폴더>/account.json", await page.evaluate(s => document.querySelector(s)?.innerText.trim() ?? null, "<계정 표시 선택자>")); if (!a.ok) throw new Error(a.message);`

0. **탭 확인**: `document.visibilityState`가 `hidden`일 때만 `page.cdp("Page.bringToFront")` 하고, 그래도 `hidden`이면 「창이 가려짐」으로 보고하고 멈춘다(숨겨진 탭은 프레임을 그리지 않아 캡처가 멈춘다).
1. **폭 맞추기**: 에뮬레이션으로 맞추고 `innerWidth`를 확인한다(1절, 휴대폰 3절).
2. **안정화**: 페이지를 연 뒤 CSS 움직임을 얼린다(2절).
3. **동작 → 준비 확인**: 동작을 다 한 뒤 글꼴·이미지·로딩 표시·열린 창을 조건 대기한다(2절).
4. **주소 확인 → 가리기**: 기대한 주소인지 보고(2절 `here`), 운영 데이터 화면이면 개인정보를 가린다(6절).
5. **찍기 → 주소 다시 확인 → 확인 → 보고**: 찍은 직후 `here`를 한 번 더 부른다. 로그인 직후 첫 이동은 앱이 준비 확인 뒤에 옛 화면으로 되돌릴 수 있고, 이때는 찍은 직후에만 드러난다. 다르면 그림을 지우고 페이지를 다시 열어 찍고, 또 다르면 멈춰 알린다. 맞으면 `check-shot.mjs`로 확인하고 그림을 연 뒤 보고 한 줄을 쓴다(4절).

| 이럴 때 | 볼 곳 |
|---|---|
| `devicePixelRatio`가 1 아님, 그림이 1600·1800·2250 폭(오른쪽·아래가 빔), 타일 그림 | `references/zoom-profile.md` |
| 휴대폰 폭이 다음 라운드에서 데스크톱 폭으로 찍힘, 배율 프로필에서 누른 곳이 어긋남(모든 폭) | 3절 |
| 긴 페이지·16384px 넘음·fullPage 반복·시간 초과(움직임 없는 화면, 꺼진 화면 포함), 앱 셸, `PageUnresponsiveError`(다이얼로그 연 뒤 포함), 라운드가 호출 도구 시간 제한(600초 등)에 걸림 | `references/long-capture.md` |
| 선택 칸이 안 열림, time 입력, 작업 공간 이름, 터치 탭, `focus()` 사건이 안 옴, 로그아웃 상태 만들기(로컬 주소만) | `references/interaction-pitfalls.md` |
| 빈 그림·흰 그림·위 일부만 그려짐, iframe만 흰 사각형 | 2절·4절, `references/zoom-profile.md` 「raw CDP」 |
| 운영 화면의 이름·전화·이메일, 다른 출처 iframe | 6절, `references/masking.md` |
| 시계·캐러셀·자동 넘김 띠·쿠키 배너로 전후가 달라지거나 두 장이 섞여 찍힘, 움직임을 재는데 초당 10프레임으로 떨어짐 | `references/dynamic-content.md` |
| 점검 사이에 로그인 계정이 바뀜(같은 프로필을 다른 사람이 씀) | 「찍는 순서」 계정 고정 |

## 1. 폭 맞추기와 캡처 여백

- **폭은 창 크기가 아니라 에뮬레이션으로 맞춘다**: `page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })`.
- **찍기 전에 폭을 확인한다.** `page.evaluate(() => [innerWidth, devicePixelRatio])`가 `[1440, 1]`이 아니면 다시 맞추고, 그래도 아니면 배율 프로필이다. 스크롤바를 숨기지 않은 전체 페이지 캡처는 1425여도 정상이다.
- **내용이 창보다 짧으면 아래가 빈 여백으로 찍힌다.** 높이를 작게 다시 맞추거나 내용 높이로 `clip`한다(절대 위치 내용은 `references/element-capture.md`). 디자인상 여백이면 둔다.
- **설정은 그 라운드에서만 남는다**(3절). 마치면 `Emulation.clearDeviceMetricsOverride`로 푼다.

## 2. 안정화와 찍기 전 준비 확인

열자마자 찍으면 반쯤 열린 메뉴, 대체 글꼴, 빈 이미지, 스켈레톤이 찍힌다. 고정 대기와 `networkidle`은 쓰지 않는다.

```js
const fs = await import("node:fs");                       // top-level await 라운드에서는 require가 안 된다
const SK = "<스킬>/scripts";
const FREEZE = fs.readFileSync(`${SK}/freeze.js`, "utf8"), READY = fs.readFileSync(`${SK}/ready.js`, "utf8");
await page.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
await page.cdp("Emulation.setScrollbarsHidden", { hidden: true }).catch(() => {});
await page.goto(URL);
await page.evaluate(`(${FREEZE})()`);                     // 페이지를 옮길 때마다 다시
await page.click("@12");                                  // 동작
await page.waitForSelector("[role=dialog]");              // 연 요소가 나타날 때까지
await page.evaluate(`window.__captureReady = ${READY}`);
await page.waitForFunction(() => window.__captureReady().ready, undefined, { timeout: 10000 }).catch(() => {});
const r = await page.evaluate(() => window.__captureReady());   // r.waiting·r.broken은 보고 「못 함」에, r.frames는 4절 --frames에
const here = async () => { const p = await page.evaluate(() => location.pathname); if (p !== "/orders") { fs.rmSync("/abs/shot.png", { force: true }); throw new Error(`기대한 주소가 아니다: ${p}`); } };   // "/orders"는 찍으려는 화면의 경로를 직접 적는다(지금 주소를 읽어 넣지 않는다)
await here();                                             // 가리기 앞
await page.screenshot({ path: "/abs/shot.png" });          // 배율 프로필이면 CDP로 찍는다: references/zoom-profile.md 대처 2
await here();                                             // 찍은 직후
```

- `freeze.js`는 CSS 애니메이션·전환·커서·스크롤바를 끈다. JS 애니메이션은 못 끄니 준비 확인도 한다. 움직임 자체를 보이는 캡처는 얼리지 않는다.
- `ready.js`는 웹 글꼴, 이미지(지연 이미지는 `eager`로 바꿔 창 밖까지), 창 안의 `aria-busy`·스켈레톤·스피너, 열린 창·메뉴·툴팁의 애니메이션 끝과 불투명도 1, 숨겨진 탭을 본다. **같은 출처 iframe 안도 똑같이 보고**, 비어 있는 iframe과 그 안의 끝나는 애니메이션도 기다린다. 다른 출처 iframe 안은 못 보니(`frames`의 `seen: false`) 찍은 뒤 4절 `--frames`로 본다. 긴 캡처도 창을 키우기 전에 한 번이면 된다(스크롤 때 스크립트가 넣는 이미지와 창 아래 iframe은 키운 뒤 한 번 더, `references/long-capture.md`).
- **자동으로 넘어가는 띠(캐러셀·배너)는 찍기 전에 멈춘다**(멈춤 단추, 또는 띠에 `pointerover`·`mouseenter`를 보내 넘김을 멈춤). 투명도 전환 중에도 계산된 `opacity`는 목표값 1로 보여 준비 확인을 통과하고, 캡처가 수 초 걸리면 다음 넘김과 겹쳐 두 장이 섞인다(`references/dynamic-content.md`).
- 10초 안에 안 끝나면(회전 배너, 영상) 그대로 찍고 `waiting`을 보고한다. 의심되면 두 장 찍어 `check-shot.mjs a.png --same b.png`.
- 툴팁은 `hover()` → 대기 → 캡처를 이어서 한다(다른 곳을 누르면 닫힘).

## 3. 휴대폰 폭(예: 390)은 캡처하는 라운드마다 다시 맞춘다

라운드가 바뀌면 에뮬레이션이 풀린다. 폭 설정(`width: 390, height: 844, deviceScaleFactor: 1, mobile: true`) → 동작 → 대기 → `innerWidth`가 390인지 확인 → 캡처를 한 라운드에 넣는다. 설정 뒤 스냅샷을 새로 떠서 ref를 쓴다.

- 배율 프로필이어도 휴대폰 폭은 환산 없이 390·dsf 1로 맞춘다(환산하면 312).
- **배율 프로필에서 `mobile: true`면 폭과 관계없이(데스크톱 1440도) 마우스·터치 좌표를 모두 배율로 나눠 보낸다.** 그대로 보내면 배율을 곱한 자리(80%면 0.8배, 위쪽·왼쪽)로 들어가 오류 없이 엉뚱한 요소나 위쪽 iframe을 누른다. `page.click`은 좌표를 나눌 수 없으니 `page.mouse.click(x / ZOOM, y / ZOOM)`이나 `Input.dispatchTouchEvent`를 쓴다. **`mobile: false`(보정 전이든 `references/zoom-profile.md` 대처 2든)면 나누지 않는다**: 나누면 거꾸로 빗나간다(80% 프로필 1440·390 실측, 2026-12-23).
  - `ZOOM`은 라운드 첫머리에 대상 사이트에서 잰 값이다(`references/zoom-profile.md` 「먼저 잰다」). `elementFromPoint`가 아니라 실제로 받은 사건의 `target`으로 맞는 요소인지 확인한다. 받은 사건이 없으면 다른 출처 iframe 안을 누른 것이다: 코드는 `references/interaction-pitfalls.md` 「터치 탭」.
  - 그래도 안 눌리면 `mobile: false`·폭 `390×배율`·`deviceScaleFactor 1/배율`로 맞춰 나누지 않고 누른다. 눌러서 잠깐만 보이는 상태(깜빡임)는 `Page.startScreencast` 프레임(`Page.screencastFrame`)으로 잡는다.
- 긴 페이지는 `fullPage`(첫 화면 반복) 대신 창 높이를 문서 높이로, 앱 셸은 가장 긴 스크롤 칸 높이로 키워 찍는다: `references/long-capture.md`.

## 4. 찍은 뒤 확인과 보고

캡처는 오류 없이 엉뚱한 그림을 내기도 한다. 찍은 파일마다 `node <스킬>/scripts/check-shot.mjs shot.png --width 1440`(폭·빈 그림·흰 비율·아래 빈 배경)을 돌리고, 통과해도 그림을 연다. 화면이 가로·세로로 되풀이된 타일 그림은 배율을 몰라도 NG로 나온다. 긴 캡처는 폭과 관계없이(PC 1440도) `--bands <키우기 전 창 높이>`(1440×900이면 900, 390×844면 844, 반복 조각)를 더한다. iframe이 있으면 찍기 직전 `ready.js`의 `frames`를 `--frames "0,0,700,900 720,0,700,900"`(`r.frames.map(f => f.rect).join(" ")`)로 넘긴다: 한 가지 색뿐인 iframe은 NG, 많이 비어 있으면 「확인」이니 그 iframe 주소를 따로 열어 견준다. 배율 프로필에서 `references/zoom-profile.md` 대처 2로 맞춰 찍은 그림이 요청 폭보다 2px 이상 넓으면 요청 폭×높이로 자른 뒤 준다(1px은 폭을 올려 맞춘 것이니 자르지 않는다. 맞추지 않고 찍은 넓은 그림은 자르면 오른쪽 내용이 사라지니 맞춰서 다시 찍는다).

NG면 원인을 고쳐 다시 찍는다(폭 → 1·3절, 빈 그림 → 대상을 화면에 들여오거나 raw CDP, 타일·반복 → references). 「확인」은 직접 본다: 아래 빈 배경, 긴 변 2576px 넘는 그림(줄여 보이니 잘라서 연다, 8000px 넘으면 통째로 열지 않는다). 눈으로는 대상이 다 들어왔는지, 누른 행의 내용인지, 가릴 칸이 모두 회색인지 본다. 요소만 찍을 때는 그 라운드에서 화면에 들여와 잰 좌표로 자른다(`clip`이 멈출 때도 `references/element-capture.md`).

**전후 비교는 같은 때 이어서 찍는다.** 사이를 두면 모니터 색 프로필이 바뀌어 색이 화면 전체에서 조금씩 달라지고 픽셀 비교가 틀어진다. 색이 전체로 다르면 바뀌지 않은 곳의 색부터 견주고, 거기도 다르면 전·후를 이어서 다시 찍는다(두 장에서 바뀌지 않은 같은 자리를 잘라 `check-shot.mjs 전-조각.png --same 후-조각.png`로 본다. 바뀌지 않은 자리인데 NG면 색이 밀린 것이다).

**보고 한 줄.** 캡처마다 이 한 줄을 쓴다(예외 문장도 이 칸에 적는다).

```text
캡처: <파일> · <폭×높이> · dsf <n> · 배율 <n%> · <방식> · 가림 <함 | 안 함: 이유> · 확인: <본 것> · 못 함: <없으면 없음>
```

- 폭×높이는 그림 파일에서 잰 값이다(`sips -g pixelWidth -g pixelHeight`). 직접 맞추거나 재지 않은 폭은 적지 않는다.
- 방식: 화면, 창 높이 키움, 구간 N개, 에뮬레이션 없이 창 폭 N, 배율 보정.
- 확인: 본 것과 찾아봤지만 없던 결함(예: 타일·반복 없음). 못 함: `waiting`, 깨진 이미지, 가리지 못한 iframe, 로그인 막힘처럼 확인 못 한 상태.

## 5. 조작 함정

Radix 선택 칸·탭(`pointerdown` 뒤 `click`), 실패 뒤 같은 이름 `createTaskSpace`, React time 입력 `fill`, 휴대폰 터치 탭, 창에 초점이 없을 때의 `focus()`, 로컬 주소의 로그아웃 상태 만들기는 `references/interaction-pitfalls.md`.

- **DOM을 고친 뒤 React 동작(클릭 등)을 이어 하면 창이 멈춘다.** 동작 전부 → DOM 고치기(시안 수정·6절 가림) → 바로 캡처.
- **긴 라운드 스크립트는 표준 입력으로 넘긴다**: `ego-browser nodejs < round.js`. 파일 경로를 인자로 주면 `SyntaxError(Invalid regular expression flags)`가 났다.
- **셸 환경 변수는 라운드 안 `process.env`에 들어오지 않는다**(`PHASE=after ego-browser nodejs …`가 안 먹어 전후 그림이 같은 이름으로 덮어써짐). 라운드마다 바뀌는 값(전후 이름·URL)은 스크립트에 직접 쓰거나 `sed`로 바꿔 넘긴다.
- **그림 후처리(`magick`·`sips`)는 라운드 밖 셸에서 한다.** 라운드 안에서 `child_process.execSync`로 부르면 `ERR_UNKNOWN_ENCODING(buffer)`로 라운드가 죽었다.

## 6. 개인정보 가림

운영·실데이터 화면을 찍으면 **기본으로 가린다**(시험 데이터면 「가림 안 함: 시험 데이터」). 데이터가 뜬 것을 기다린 뒤 찍기 직전에 `` page.evaluate(`(${MASK})(${JSON.stringify(SELECTORS)}, ${JSON.stringify(KEEP)})`) ``(`MASK` = `scripts/mask.js` 내용, `SELECTORS` = 표 밖에서 사람이 나오는 상자, `KEEP` = 남길 문구)로 가리고, 찍은 뒤 `` `(${MASK})()` ``로 다시 불러 `masked`·`left`·`missing`(맞는 곳이 없는 선택자)이 하나라도 있거나 오류(새로고침·주소 바뀜)가 나면 그림을 지우고 다시 찍는다. 코드는 `references/masking.md`.

- **표는 `KEEP`에 적은 문구만 남기고 모두 가려진다**(이름은 모양으로 못 찾는다). 확인할 상태·날짜·단추 문구를 `KEEP`에 적는다. 날짜는 `/…/` 정규식으로 주고, 생년월일이 보이면 넣지 않는다. `role` 없이 `div`로 만든 표는 표 밖이라 선택자로 준다. 표 안의 상품명·가격도 적지 않으면 가려진다.
- **표 밖(카드·상세·입력 칸·팝업)은 이름이나 사람별 금액이 나오는 상자를 선택자로 준다.** 상품 가격은 둔다. 전화(휴대폰, 구분자 있는 유선)·이메일·주민번호 모양은 화면 전체에서 훑어 가린다.
- 재확인이 0이어도 그림을 열어 이름이 남았는지 본다: 선택자로 주지 않은 상자, CSS로 그린 글자, 사진은 세지 않는다.
- `frames`는 문서에 그려진(창 아래 포함) 다른 출처 iframe 수다. 0이 아니면 그 안은 못 가리니 그 영역을 잘라 내거나 찍지 않는다. 가리지 않은 원본 그림은 남기지 않는다.

## 스킬 피드백

아래 중 하나면 작업은 계속하고, `$SKILL_FEEDBACK_FILE`(없으면 `~/.skill-feedback/inbox.md`, 폴더가 없으면 만듦)에 한 줄을 덧붙인다.
- 버그: 안내가 틀렸거나 안내대로 해도 캡처가 잘못 나옴(ego-browser 원본에서 겪은 캡처 함정도 이 스킬 이름으로)
- 놓침: 이 스킬로 낸 캡처를 사용자가 고치거나 지적했고, 이 스킬이 잡았어야 함(요구 변경·취향 차이 제외)

`- YYYY-MM-DD | browser-capture-tips | <유형> | <파일> | 증상 | 재현 | 고칠 방향`
칸 안에는 `|`를 쓰지 않는다. 놓침이면 파일에 잡았어야 할 참조 파일, 증상에 사용자가 고친 것, 고칠 방향에 더할 항목을 적는다. 회사·개인 정보(사람·회사·저장소·화면 이름, 주소, 토큰)는 일반화해 적는다. 고칠 때는 `evals/README.md` 「피드백을 고칠 때」대로 재현 화면부터 더한다.
