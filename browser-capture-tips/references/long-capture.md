# 긴 캡처·앱 셸·캡처 멈춤

`SKILL.md` 3절에서 이어진다. 휴대폰 긴 페이지, 안쪽 스크롤 영역(앱 셸), 캡처가 멈추거나 시간 초과일 때 읽는다. 날짜는 재현·보고 기준이다(Ego Lite, macOS).

## 긴 페이지

- **긴 페이지 전체는 fullPage 대신 창 높이를 문서 높이로 맞춰 화면 캡처한다.** 390·`mobile: true`에서 `screenshot({ fullPage: true })`는 오류 없이 첫 화면 높이 조각이 반복된 그림을 낸다. 문서 높이를 재서 에뮬레이션 높이를 그만큼 다시 맞춘 뒤 일반 화면 캡처로 찍는다.
  ```js
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: h, deviceScaleFactor: 1, mobile: true });
  await page.screenshot({ path: "/abs/phone-full.png" });   // fullPage 쓰지 않음
  ```
  높이를 바꾸면 `100vh` 요소가 늘어날 수 있으니 그림을 열어 확인한다(`SKILL.md` 4절). 어느 폭·방법으로 찍었든 긴 캡처는 `check-shot.mjs --bands <키우기 전 창 높이>`로 맨 위가 아래에서 되풀이되는지 본다(PC 1440×900이면 900. 배율 프로필에서 조각 높이가 창 높이와 달라도 잡는다). 증상과 이 우회는 2026-12-17 스킬 피드백 보고 기준이다.
- **창 높이를 키우기 전에 준비 확인을 한 번 하면 된다.** `ready.js`가 `loading="lazy"` 이미지를 `eager`로 바꿔 창 밖 이미지까지 미리 받는다(2026-12-20 Ego Lite 실측: 창 밖 지연 이미지가 바꾼 뒤 1.5초에 받아짐, evals `gallery-once`). 스크롤할 때 스크립트가 넣는 이미지(IntersectionObserver, `data-src`)는 못 잡으니, 키운 뒤 빈 칸이 보이면 `ready()`를 한 번 더 돌린다. 창 아래에 iframe이 있으면 키운 뒤 늘 한 번 더 돌린다(창 밖 iframe의 로딩 표시·애니메이션은 창에 들어와야 본다).
- **긴 그림은 잘라서 연다.** 찍는 쪽 한계와 여는 쪽 한계가 다르다.
  - 여는 쪽(2026-12-20 Read 실측: 1440×6000이 618×2576으로 보였다): Claude는 긴 변이 2576px(옛 모델 1568px)을 넘는 그림을 줄여서 본다. 1440×6000 캡처는 약 618×2576으로 줄어 14px 글자가 6px이 된다. API는 한 변이 8000px 넘는 그림을 거부한다(chrome-devtools-mcp 이슈 #879가 이 오류다). 그래서 긴 그림은 `magick shot.png -crop 1440x2000 +repage part-%02d.png`로 잘라 조각을 열고, 8000px 넘는 그림은 통째로 열지 않는다. `check-shot.mjs`가 「확인 open」으로 알린다.
  - 찍는 쪽: 장치 px 16384가 한계다(Chromium 텍스처 한계). 2026-12-20 Ego Lite 실측: 1440×16000은 찍혔고, 1440×20000은 `screenshot`·CDP `captureBeyondViewport` 모두 「Unable to capture screenshot」 오류였다(반복·깨진 그림이 아니라 오류). 문서가 16384px을 넘으면 구간을 나눠 찍고 이어 붙이며, 보고에 구간 수를 적는다. 창 스크롤 페이지는 높이를 구간 크기로 맞추고 `scrollTo`로 옮긴다. 마지막 구간은 최대 스크롤에서 멈춰 앞 구간과 겹치므로, 실제 `scrollY`를 읽어 겹친 위를 잘라 잇는다(아래. 2026-12-20 실측: 17000px 문서가 10000 + 7000으로 1440×17000, 색 띠 경계가 맞음. 겹침을 자르지 않으면 20000px이 됐다). 앱 셸은 안쪽 칸의 `scrollTop`으로 옮긴다(`scrollTo`는 안쪽 칸을 움직이지 않아 같은 구간이 반복된다, 실측 전).
    ```js
    const H = 10000, OUT = "/abs";
    await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: H, deviceScaleFactor: 1, mobile: false });
    const total = await page.evaluate(() => document.documentElement.scrollHeight);   // 키운 뒤 잰다(100vh 요소가 늘어남)
    const crops = [];
    for (let i = 0; i * H < total; i++) {
      await page.evaluate(y => scrollTo(0, y), i * H);
      const top = i * H - await page.evaluate(() => scrollY);                         // 마지막 구간에서 겹친 높이
      await page.screenshot({ path: `${OUT}/part-${i}.png` });
      crops.push(`\\( ${OUT}/part-${i}.png -crop 1440x${Math.min(H, total - i * H)}+0+${top} +repage \\)`);
    }
    console.log(`magick ${crops.join(" ")} -append ${OUT}/full.png   # 셸에서 돌리고 높이가 ${total}인지 확인`);
    ```

## 안쪽 스크롤 영역(앱 셸)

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

## 캡처가 멈추거나 시간 초과일 때

- **먼저 탭이 숨겨졌는지 본다.** 창이 최소화·가려짐·다른 데스크톱·화면 꺼짐이면 그 탭은 프레임을 그리지 않아 캡처가 새 프레임을 기다리며 멈춘다(Chromium `page_handler.cc` 주석, Cursor·claude-code #78221 보고). 이때도 `evaluate`·스냅숏은 된다. `document.visibilityState`가 `hidden`이면 `page.cdp("Page.bringToFront")` 뒤 다시 보고, 그래도 `hidden`이면 「창이 가려짐」으로 보고하고 멈춘다. `visible`이면 앞으로 가져오지 않는다(사용자 창을 빼앗지 않게). `ready.js`는 이때 `hidden tab`을 알린다.
  - 2026-12-20 Ego Lite 실측: 같은 작업 공간에서 뒤에 있는 탭도 `visible`이고 `requestAnimationFrame`이 돌았다. CDP `Browser.setWindowBounds`로 창을 최소화해도 적용되지 않아 `hidden`을 만들지 못했다. 캡처 시간은 같은 탭에서 0.06–8.2초로 들쭉날쭉했다(뒤 탭·앞 탭 모두). `Emulation.setFocusEmulationEnabled`는 `visible` 탭에서는 차이를 확인하지 못해 넣지 않았다.
- **캡처가 멈추면 한 번 다시 찍는다.** 에뮬레이션을 건 뒤 `screenshot()`이 가끔 `PageUnresponsiveError`(15초 안에 프레임 없음)로 실패한다(390에서 화면·clip 캡처를 번갈아 찍으면 두 번에 한 번꼴). 같은 라운드에서 같은 옵션으로 한 번 다시 찍으면 찍혔다. **시간 초과 뒤 처음 찍힌 그림은 버리고 한 장 더 찍는다**(아래 줄). 두 번째도 실패하면 수치 재기(크기·좌표를 읽는 `evaluate`)와 찍기를 나눠 다시 찍고, 그래도 실패하면 페이지 상태를 보고 멈춘다. 탭이 보이고 화면도 그려지는데 캡처만 15초를 넘긴 때에 나누고 다시 하니 됐다는 보고가 근거다(2026-12-24, 원인 모름, 재현 못 함). 탭 여러 개를 동시에 찍지 않는다(같은 날 탭 세 개를 동시에 찍을 때 다섯 번 15초를 넘겼다). CDP `Page.captureScreenshot`도 같다(2026-12-18: 실패·성공이 번갈아 나왔고, 실패 뒤 `Page.bringToFront` 하고 다시 찍으면 8번 모두 찍힘).
  - **그 첫 그림은 확대돼 왼쪽 위만 찍힐 수 있다.** 폭·그림 크기는 맞아 `check-shot.mjs --width`가 통과한다. 2026-12-25 Ego Lite 실측(Retina 화면): 폭을 새로 맞추고 첫 캡처를 1–15ms에 끊은 뒤 찍으니 50번 중 18번 첫 장이 2배(배율 80% 대처 2는 1.6배)였고, 이어 찍은 둘째·셋째 장은 모두 정상이었다. 배율 100%·80%, 1440·390, CDP·`page.screenshot` 모두 같고, 끊지 않으면 0번이었다. 의심되면 한 장 더 찍어 `check-shot.mjs a.png --same b.png`로 견준다(어느 장이 확대됐는지 알려 준다).
  - **옆 시트·다이얼로그를 연 뒤 멈추면 에뮬레이션을 풀고 찍는다.** 1440 에뮬레이션 중 목록 행을 눌러 옆 시트(상세 패널)를 열자 `screenshot`이 `PageUnresponsiveError`로 멈췄고, `bringToFront` 뒤 재시도·raw CDP `Page.captureScreenshot`도 시간 초과였다(2026-12-19 스킬 피드백 보고 기준). 이때는 `Emulation.clearDeviceMetricsOverride`로 풀고 페이지를 다시 열어(그 시트까지 다시 열고) 실제 창 폭으로 찍는다. 보고에 「에뮬레이션 없이 창 폭 N으로 찍음」이라고 적는다.
  - **다이얼로그(확인 창)를 연 뒤 `page.screenshot`이 `PageUnresponsiveError`로 멈추면** 에뮬레이션이 없어도 CDP `Page.captureScreenshot`(`format: "jpeg"`)을 먼저 쓰고, 실패하면 `Page.bringToFront` 뒤 한 번 다시 찍는다(2026-12-20 보고 기준, 관리자형 웹 1440). 그래도 안 되면 위 줄대로 에뮬레이션을 풀고 찍는다.
  - **움직임이 없는 화면에서 시간 초과면 움직임을 만들어 다시 찍는다.** 멈춘 플레이어 화면을 1440 에뮬레이션으로 찍자 시간 초과였고, 영상·움직임이 도는 상태에서는 찍혔다(2026-12-23 보고 기준). 캡처는 새 프레임을 기다리는데 바뀌는 것이 없으면 프레임이 안 나올 수 있다. `bringToFront` 뒤 아래 `tick`(30ms마다 배경색이 바뀌는 2px 점)을 켠 채 다시 찍고 지운다. 2026-12-25 실측(80% 프로필의 정적인 화면, 1440·390, 1.5초 제한): 그냥 이어 찍으면 80장 중 35장이 시간 초과(거의 한 장 걸러 한 장)였고, 점을 켜면 64장 모두 찍혔다. `clip`을 준 캡처는 점이 `clip` 밖이면 안 풀리니 창 전체를 찍고 자른다(`element-capture.md`). 투명도만 바꾸는 `animate`로는 안 풀렸다는 보고가 있어(그날 실측에서는 64장 모두 찍힘) 페이지가 매번 다시 그리는 `setInterval`을 쓴다. 점은 그림에서 색 1단계(255 중) 안이라 안 보인다. 검정·흰색으로 바꾸면 점이 찍힌다.
  - **화면이 꺼져 있는지도 본다.** 화면이 꺼진 동안 `PageUnresponsiveError`로 멈췄고 깨우자 풀렸다는 보고가 있다(2026-12-23). 라운드 밖 셸에서 `system_profiler SPDisplaysDataType | grep "Display Asleep: Yes"`가 나오면 `caffeinate -u -t 60 &`로 깨우고 다시 찍는다(잠금은 풀리지 않는다). 위 줄과 같은 원인(새 프레임이 안 나옴)으로 보이지만 확인하지 못했다: 같은 날 화면 3대가 모두 꺼진 채 멈춘 화면·움직이는 화면을 찍으니 둘 다 0.1초 안에 찍혔다. 꺼진 화면만으로 늘 멈추지는 않는다.
  - **창이 다른 화면 위에 최대화돼 있으면 시간 초과가 이어진다.** `requestAnimationFrame`이 돌고 `visibilityState`가 `visible`이어도 에뮬레이션 뒤 `Page.captureScreenshot`이 계속 시간 초과였고, 작업 공간을 새로 만들어도 같았다(2026-12-21 보고 기준). 창 상태를 `normal`로 풀면 찍혔다. **`normal`로 되돌린 뒤에는 폭을 다시 맞추고 `innerWidth`를 확인한다.** 재시도 래퍼에 모두 넣어 둔다(`shoot({ format: "png" }, refit)`):
    ```js
    const tick = (on) => page.evaluate((on) => {
      document.getElementById("capture-tick")?.remove();
      if (!on) return;
      const d = document.createElement("div");
      d.id = "capture-tick";
      d.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;pointer-events:none";
      document.body.append(d);
      let n = 0;
      const t = setInterval(() => { if (d.isConnected) d.style.background = `rgba(0,0,0,${n++ % 2 ? 0 : 0.004})`; else clearInterval(t); }, 30);
    }, on).catch(() => {});
    // refit: 폭을 다시 맞추는 함수. 예: () => page.cdp("Emulation.setDeviceMetricsOverride", { … }), 배율 프로필이면 () => fit(1440, 900)
    const shoot = async (req, refit) => {
      const cap = async () => (await page.cdp("Page.captureScreenshot", req)).data;
      const wide = () => page.evaluate(() => innerWidth), want = await wide();
      try {
        for (let i = 0; i < 3; i++) {
          const data = await cap().then((first) => (i ? cap() : first)).catch(() => null);   // 다시 찍을 때는 첫 장을 버리고 한 장 더
          if (data) return data;
          if (i === 0) { await page.cdp("Page.bringToFront").catch(() => {}); await tick(true); }
          if (i === 1) {
            const { windowId } = await page.cdp("Browser.getWindowForTarget");
            await page.cdp("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } }).catch(() => {});
            await refit();
            if (await wide() !== want) throw new Error(`창 상태를 바꾼 뒤 폭이 ${want}으로 안 돌아옴`);
          }
        }
        throw new Error("캡처 시간 초과 3회: 화면이 꺼졌는지·페이지 상태를 보고 멈춘다");
      } finally { await tick(false); }
    };
    ```
- **에뮬레이션 뒤 `fullPage`가 매번 시간 초과면 CDP로 찍는다.** (`fullPage`는 환경에 따라 창 높이만 찍거나, 첫 화면 조각을 반복하거나, 시간 초과로 실패한다. 어느 쪽이든 긴 캡처는 창 높이를 키운 일반 캡처나 아래 CDP로 찍는다.) 2026-12-18 Ego Lite에서 폭 에뮬레이션(1440·390) 뒤 `screenshot({ fullPage: true })`가 매번 15초 시간 초과였다(에뮬레이션 없이는 됨). `Page.captureScreenshot`에 `captureBeyondViewport: true`와 문서 크기 `clip`(`scale: 1`)을 주면 전체가 찍혔다(위 재시도 함께).

- **한 라운드에 너무 많이 찍지 않는다.** 화면 26개 × 2폭을 한 라운드로 찍다가 호출 도구(셸 실행)의 600초 제한에 걸려 배경으로 넘어갔고(2026-12-20 보고 기준), `ego-browser nodejs` 한 번이 120–180초에서 멈춘 적도 있다. 라운드를 화면 묶음으로 나눈다(라운드마다 몇 분 안, 예: 화면 5–10개). 라운드마다 찍은 파일을 결과 폴더에 바로 쓰고, 멈추면 남은 화면만 다음 라운드로 다시 돌린다. 폭은 라운드마다 다시 맞춘다(`SKILL.md` 3절).

## 실험 기능 표기

`Page.captureScreenshot`의 `fromSurface`·`captureBeyondViewport`는 CDP에서 실험 기능이라 Ego Lite 버전이 바뀌면 동작이 달라질 수 있다. 이 문서와 `zoom-profile.md`의 해당 줄은 확인한 날짜를 붙여 두고, 새 버전에서 다르게 동작하면 날짜와 함께 고친다.
