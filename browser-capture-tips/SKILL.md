---
name: browser-capture-tips
description: ego-browser로 화면을 캡처·QA할 때 함께 읽는다. 드롭다운·메뉴·툴팁 캡처 대기, 1440 폭 맞춤과 캡처 여백, 확인한 함정 모음. ego-browser 원본 스킬은 고치지 않고 이 스킬에 보충한다.
---

# 브라우저 캡처 보충

ego-browser 스킬(원본)과 함께 읽는다. 원본은 설치할 때마다 덮어쓰므로 고치지 않고, 직접 겪은 캡처 함정은 여기에 모은다.

## 1. 드롭다운·메뉴·툴팁은 연 뒤 기다렸다 찍는다

- 열자마자 찍으면 펼쳐지는 애니메이션 중간(반투명·반쯤 열림)이나 닫힌 상태가 찍힌다.
- 연 뒤 약 700ms 기다렸다 찍는다. 열린 요소를 알면 `waitForSelector`(예: `[role=listbox]`, `[role=menu]`, `[role=tooltip]`)로 나타날 때까지 기다린 뒤 남은 애니메이션 몫으로 `waitForTimeout(700)`을 더한다.
- 툴팁은 `hover()`로 연다. 같은 라운드에서 다른 곳을 클릭·이동하면 닫히므로 hover → 대기 → 캡처를 이어서 한다.

```js
await page.click("@12");                       // 드롭다운 열기
await page.waitForSelector("[role=listbox]");
await page.waitForTimeout(700);                // 펼침 애니메이션 끝날 때까지
await page.screenshot({ path: "/abs/dropdown.png" });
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
- **설정은 남는다.** 에뮬레이션은 페이지를 옮겨도 유지된다. 캡처를 마치면 `Emulation.clearDeviceMetricsOverride`로 풀어 사용자 화면을 되돌린다.
- 확인 필요: 사이트별 확대·축소(브라우저 배율이 100%가 아님)일 때 1440 캡처에 여백이 생기는 경우는 이번에 재현하지 않았다. 자른 캡처의 배율 어긋남은 artifact report `reference.md`의 안내를 따른다(배율 100%로 되돌리거나 요소 기준 clip).

## 스킬 피드백

아래 중 하나면 작업은 그대로 계속하고, `$SKILL_FEEDBACK_FILE`(없으면 `~/.skill-feedback/inbox.md`, 폴더가 없으면 만듦)에 한 줄을 덧붙인다.
- 버그: 이 스킬의 안내가 틀렸거나 안내대로 해도 캡처가 잘못 나옴(ego-browser 원본에서 겪은 캡처 함정도 이 스킬 이름으로 적는다)
- 놓침: 이 스킬로 낸 캡처를 사용자가 고치거나 지적했고, 이 스킬이 잡았어야 하는 것임(요구 변경·취향 차이는 제외)

`- YYYY-MM-DD | browser-capture-tips | <유형> | <파일> | 증상 | 재현 | 고칠 방향`
유형은 `버그`·`놓침` 중 하나이고, 칸 안에는 `|`를 쓰지 않는다. 놓침이면 파일에 잡았어야 할 참조 파일(없으면 SKILL.md), 증상에 사용자가 고친 것, 재현에 나온 상황, 고칠 방향에 더할 항목을 적는다.
회사·개인 정보(사람·회사·저장소·화면 이름, 주소, 토큰)는 쓰지 않고 일반화해 적는다.
