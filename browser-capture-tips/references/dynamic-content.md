# 동적 내용 고정

`SKILL.md` 「찍는 순서」 표에서 이어진다. Playwright Clock·Argos·BackstopJS의 방식을 ego-browser CDP로 옮긴 것이다.

시계·「3분 전」·카운트다운·캐러셀·쿠키 배너가 전후 비교를 흔들면 고정한다. 비교와 상관없는 한 장이면 하지 않는다.

- 숨기기(`visibility:hidden`, 자리 남김)와 지우기(`display:none`, 자리 없앰)를 구분한다. 배치를 비교하는 전후 캡처는 숨기기를 쓰고, 화면을 덮는 쿠키 배너·채팅 단추만 지운다. 숨기거나 지운 것은 보고에 적는다.
- 자동으로 넘어가는 띠(캐러셀·배너)는 찍기 전에 넘김을 멈춘다. 멈춤 단추가 있으면 누르고, 없으면 띠에 마우스를 올린 것처럼 이벤트를 보낸다(`el.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }))`, `mouseenter`도). 장마다 찍을 때는 다음·이전 단추나 점 단추로 그 장을 띄운 뒤 찍는다. 넘김을 멈추지 않으면 `ready.js` 조건(불투명도 1·애니메이션 끝)을 통과해도 투명도 전환 중인 두 장이 섞여 찍힌다(계산된 `opacity`는 전환 목표값이라 1로 보이고, 캡처가 수 초 걸려 다음 넘김과 겹친다. 5초 자동 넘김 배너, 2026-12-20 보고 기준). 멈췄는지는 두 장을 찍어 `check-shot.mjs a.png --same b.png`로 본다.
- **움직임을 재는(프레임 간격·숫자가 올라가는 시간) 동안에는 페이지를 0.2초마다 건드린다.** 조작 없이 1–3초 지나면 `requestAnimationFrame` 간격이 13ms에서 107ms(초당 10번쯤)로 벌어져 측정이 성겨진다. 긴 `evaluate` 하나로 기다려도 같다. 아래처럼 짧은 `evaluate`를 되풀이하면 끝까지 13ms다(마우스를 0.2초마다 조금씩 움직여도 풀리지만 `hover`가 걸릴 수 있다. 2026-12-26 Ego Lite 실측, 10초씩).
  ```js
  for (const end = Date.now() + 5000; Date.now() < end;) { await page.evaluate(() => 1); await new Promise((r) => setTimeout(r, 200)); }   // 5000 = 재는 시간
  ```
- 시각은 페이지를 열기 전에 `Date`의 시작 시각을 고정한다(아래 조각은 고정한 시각부터 시간이 흐르게 해서 `debounce`·`throttle` 같은 시간 비교 코드가 멈추지 않게 한다). 부작용: `new` 없이 부른 `Date()`는 TypeError가 나고, 같은 탭의 다음 이동에도 계속 걸린다(풀려면 반환된 `identifier`로 `Page.removeScriptToEvaluateOnNewDocument`). 화면이 이상하면 쓰지 않는다. 시간·타이머 전체 멈춤(`Emulation.setVirtualTimePolicy`)은 화면이 안 그려질 수 있어 쓰지 않는다.
  ```js
  const { identifier } = await page.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `{const D=Date,off=${Date.parse("2026-12-20T10:00:00+09:00")}-D.now();
    Date=class extends D{constructor(...a){super(...(a.length?a:[D.now()+off]))}static now(){return D.now()+off}};}` });
  await page.goto(URL);
  ```
