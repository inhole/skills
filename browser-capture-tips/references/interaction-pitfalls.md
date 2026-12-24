# 조작 함정 모음

캡처보다 조작(클릭·입력·작업 공간)에서 겪은 함정이다. `SKILL.md` 5절에서 이어진다. 날짜는 재현·보고 기준이다.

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
- **휴대폰 에뮬레이션(`SKILL.md` 3절)에서 사용자 제스처가 필요한 탭은 터치 이벤트로 보낸다.** `mobile: true`에서 `page.click`·`mouse.click`으로는 소리 있는 영상 `play()`처럼 사용자 제스처가 필요한 동작이 안 되고, `Input.dispatchTouchEvent` 탭은 됐다(2026-12-18 스킬 피드백 보고 기준). 좌표는 그 라운드에서 잰 화면 좌표(`getBoundingClientRect` 가운데)를 쓴다.
  ```js
  const pt = [{ x: 195, y: 420 }];
  await page.cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt });
  await page.cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  ```
  - **배율 프로필의 `mobile: true`에서는 폭(1440·390)과 관계없이 마우스·터치 좌표를 배율로 나눠 보내고, 받은 사건의 `target`으로 확인한다**(규칙은 `SKILL.md` 3절, `mobile: false`면 나누지 않는다). 80% 프로필에서 요소 가운데 좌표를 그대로 보내자 페이지의 포인터 사건 좌표가 0.8배로 들어가 막대 대신 그 위 금액 글을 끌었고 오류는 없었다(2026-12-21 보고 기준). `elementFromPoint(x, y)`는 보낸 좌표가 아니라 페이지 좌표로 답하므로 어긋남을 못 잡는다. `ZOOM`은 대상 사이트에서 `mobile: false`·`deviceScaleFactor` 1로 맞추고 보정 전에 한 번 잰 `devicePixelRatio`(`zoom-profile.md` 「먼저 잰다」), 배율 100%면 1이다. `mobile: true`로 재면 배율 프로필에서도 1이 나온다. 2026-12-23 실측(80% 프로필, 1440, 다른 출처 iframe 아래 단추): `mobile: true`에서 `page.click`·`mouse.click`·터치를 그대로 보내면 모두 위쪽 iframe에 들어가 페이지가 받은 사건이 없었고(`__hit` 없음), 나누면 단추에 맞았다. `mobile: false`(대처 2)는 그대로 보내야 맞고 나누면 빗나갔다.
    ```js
    const SEL = ".bar";                                            // 누를 요소
    const c = await page.evaluate((sel) => {
      const r = document.querySelector(sel).getBoundingClientRect();
      document.addEventListener("pointerdown", (e) => { window.__hit = e.target.closest(sel) ? "ok" : e.target.outerHTML.slice(0, 80); }, { once: true, capture: true });
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, SEL);
    const pt = [{ x: c.x / ZOOM, y: c.y / ZOOM }];
    // 마우스면 아래 두 줄 대신: await page.mouse.click(pt[0].x, pt[0].y, { label: "press the target" });
    await page.cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt });
    await page.cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const hit = await page.evaluate(() => window.__hit);           // "ok"가 아니면 엉뚱한 요소, undefined면 iframe 안: 멈추고 좌표를 다시 잰다
    ```
- **창에 초점이 없으면 `element.focus()`를 불러도 `focus`·`focusin` 사건이 오지 않는다.** 「초점이 가면 멈춤」 같은 동작이 멀쩡해도 고장으로 보인다. `document.activeElement`는 바뀌므로 그것만 보고 초점이 갔다고 판단하지 않는다. 초점 동작을 시험하기 전에 초점 에뮬레이션을 켜고, 끝나면 끈다. 사용자의 창을 앞으로 가져올 필요가 없다.
  ```js
  await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
  try {
    // 초점 시험: document.hasFocus()가 true인지 먼저 본다
  } finally {
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: false });
  }
  ```
  - 2026-12-25 실측(ego 창이 맨 앞이 아닐 때, 로컬 시험 페이지의 단추, 두 번 같은 결과):

    | | `focus`·`focusin` | `document.hasFocus()` | `activeElement` | `:focus` 규칙 | `:focus-within` |
    |---|---|---|---|---|---|
    | 켜기 전 | 안 옴 | `false` | 그 단추 | 안 걸림 | 걸림 |
    | 켠 뒤 | 옴 | `true` | 그 단추 | 걸림 | 걸림 |
    | 끈 뒤 | 안 옴 | `false` | 그 단추 | 안 걸림 | 걸림 |
  - 켜고 끄는 순간 페이지의 `window`에도 `focus`·`blur` 사건이 온다. 창 초점에 반응하는 화면이면 그 영향을 함께 본다.
- **로그아웃 상태는 로컬 주소의 쿠키만 지워서 만든다.** ego에서는 쿠키 읽기(`Network.getCookies`)가 막혀 있지만, 그 주소의 쿠키는 이름을 몰라도 지울 수 있고 스크립트가 못 읽는 `HttpOnly` 쿠키도 지워진다(2026-12-24 가짜 로컬 주소 실측).
  - **로컬 주소(`localhost`, `127.0.0.1`, `*.localhost`)에서만 쓴다.** 작업 공간은 사용자가 로그인해 둔 프로필의 쿠키를 함께 쓰므로, 운영·개발 서버 주소에서 지우면 사용자가 로그아웃된다. 그런 주소의 로그아웃 화면이 필요하면 지우지 말고 사용자에게 묻는다.
  - **프로필 전체 지우기(`Network.clearBrowserCookies`, `Storage.clearCookies`)는 쓰지 않는다.** 모든 사이트에서 로그아웃되고 되돌릴 수 없다(ego-browser 원본 `clearing-state.md`).
  - 쿠키는 포트를 가리지 않아 같은 호스트의 다른 로컬 앱도 함께 로그아웃된다. 시험용 호스트 이름을 따로 쓴다(예: `logout-test.localhost`. `*.localhost`는 따로 설정하지 않아도 내 컴퓨터로 열린다).
  ```js
  const { origin, hostname } = new URL(await page.evaluate(() => location.href));
  if (!/^(localhost|127\.0\.0\.1|[\w.-]+\.localhost)$/.test(hostname)) throw new Error(`로컬 주소가 아니라 쿠키를 지우지 않는다: ${hostname}`);
  await page.cdp("Storage.clearDataForOrigin", { origin, storageTypes: "cookies" });   // 하나만이면 page.cdp("Network.deleteCookies", { name: "<이름>", url: origin })
  await page.reload();
  ```
