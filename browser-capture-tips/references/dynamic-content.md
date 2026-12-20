# 동적 내용 고정

`SKILL.md` 「찍는 순서」 표에서 이어진다. Playwright Clock·Argos·BackstopJS의 방식을 ego-browser CDP로 옮긴 것이다.

시계·「3분 전」·카운트다운·캐러셀·쿠키 배너가 전후 비교를 흔들면 고정한다. 비교와 상관없는 한 장이면 하지 않는다.

- 숨기기(`visibility:hidden`, 자리 남김)와 지우기(`display:none`, 자리 없앰)를 구분한다. 배치를 비교하는 전후 캡처는 숨기기를 쓰고, 화면을 덮는 쿠키 배너·채팅 단추만 지운다. 숨기거나 지운 것은 보고에 적는다.
- 시각은 페이지를 열기 전에 `Date`의 시작 시각을 고정한다(아래 조각은 고정한 시각부터 시간이 흐르게 해서 `debounce`·`throttle` 같은 시간 비교 코드가 멈추지 않게 한다). 부작용: `new` 없이 부른 `Date()`는 TypeError가 나고, 같은 탭의 다음 이동에도 계속 걸린다(풀려면 반환된 `identifier`로 `Page.removeScriptToEvaluateOnNewDocument`). 화면이 이상하면 쓰지 않는다. 시간·타이머 전체 멈춤(`Emulation.setVirtualTimePolicy`)은 화면이 안 그려질 수 있어 쓰지 않는다.
  ```js
  const { identifier } = await page.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `{const D=Date,off=${Date.parse("2026-12-20T10:00:00+09:00")}-D.now();
    Date=class extends D{constructor(...a){super(...(a.length?a:[D.now()+off]))}static now(){return D.now()+off}};}` });
  await page.goto(URL);
  ```
