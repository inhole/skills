# 브라우저 배율이 100%가 아닌 프로필

`SKILL.md` 1절에서 폭을 맞춘 뒤 `[innerWidth, devicePixelRatio]`가 `[1440, 1]`이 아니면 이 문서를 따른다. 증상·수치는 아래 각 줄의 날짜와 보고 기준이다(Ego Lite, macOS). 아래 타일 판정은 `scripts/check-shot.mjs <png> --width 1440`이 배율을 몰라도 한다(배율 약 91% 이상이나 50% 미만이면 못 찾으니 `--zoom 0.95 --height 900`을 더한다. `--height`는 `fit(w, h)`에 준 h, 배율을 곱하기 전 값이고, `--zoom`을 주면 그림 폭은 판정하지 않는다). 긴 캡처면 보정했든 안 했든 `--bands 900`(키우기 전 창 높이)도 더한다: 배율 때문에 다른 높이로 되풀이된 조각까지 찾는다(배율 50% 초과).

로그인된 실제 프로필(사이트 배율 90%·80%로 저장됨)로 연 관리자 페이지에서 하루에 네 번 보고됐다(2026-12-17 스킬 피드백, 이 절의 수치는 그 보고 기준). 같은 설정이 로컬 페이지에서는 1440으로 맞았다.

- **증상:** 1440 에뮬레이션을 걸어도 `innerWidth`가 1600(90%)·1800(80%)·1614로 남고 `devicePixelRatio`가 0.9·0.8이다. 캡처는 1440이 아니라 약 1/배율 배 넓은 그림(80%에서 2250 폭)이고, 페이지 좌표 `clip`·배율 환산 자르기 모두 엉뚱한 곳을 찍는다. 단축키 `Meta+0`·`ControlOrMeta+0`으로 배율이 안 돌아오고, CDP `Page.captureScreenshot`의 `clip`은 효과가 없거나 시간 초과였다.
- **먼저 잰다.** 폭을 맞춘 뒤 `page.evaluate(() => [innerWidth, devicePixelRatio])`가 `[1440, 1]`이 아니면 배율이 걸린 프로필이다. 배율 = `devicePixelRatio`(에뮬레이션 `deviceScaleFactor` 1 기준).
  - **대상 사이트로 이동한 뒤 잰다.** 사이트 배율은 사이트마다 저장되므로 새 작업 공간 첫 탭(빈 페이지)에서 재면 1이 나와 보정이 빠지고 1440 대신 1800 폭으로 찍힌다(80% 프로필). `goto`로 대상 사이트를 연 뒤 잰다.
  - **라운드 첫머리에 한 번만 재서 변수로 쓴다.** 보정(대처 2)을 건 뒤 다시 재면 `devicePixelRatio`가 1로 나오고, 그 값으로 다시 맞추면 두 번째 화면부터 확대된 그림이 나온다. 화면마다 폭을 맞추는 함수(`fit()` 등)는 처음 잰 배율 변수를 받아 쓰고, 그 안에서 다시 재지 않는다.
    ```js
    await page.goto(URL);                                         // 대상 사이트 먼저
    // 에뮬레이션을 풀고 재면 Retina 화면에서 화면 배율 2가 곱해진다(80%가 1.6)
    await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    const ZOOM = await page.evaluate(() => devicePixelRatio);     // 라운드에 한 번
    const fit = (w, h) => page.cdp("Emulation.setDeviceMetricsOverride",   // toFixed: 0.800000011920929 같은 오차를 없앤 뒤 올린다
      { width: Math.ceil((w * ZOOM).toFixed(2)), height: Math.round(h * ZOOM), deviceScaleFactor: 1 / ZOOM, mobile: false });
    ```
  - **폭은 반올림하지 않고 올린다.** 폭×배율이 정수가 아니면 배치 폭에 소수가 남는다. 80%에서 1024를 반올림하면 `innerWidth`는 1024로 보여도 실제 폭은 1023.75라 1024 이상용 규칙이 안 걸린다. **80%에서 1024를 맞추면 실제 폭은 1025, 768을 맞추면 768.75가 된다**(그림은 1025·769 폭, 2026-12-24 실측). `check-shot.mjs --width 1024`는 이 1px을 「확인」으로 낸다.
  - **`max-width` 쪽 경계(1023·767)를 찍을 때는 `fit`의 `Math.ceil`을 `Math.floor`로 바꾼다.** 올리면 1023.75·767.5가 되어 1023·767 이하용 규칙이 안 걸리고, 내리면 1022.5·766.25로 걸린다.
  - **경계 폭은 찍기 전에 원하는 규칙이 걸렸는지 본다**(`innerWidth`는 반올림한 값이라 못 가린다).
    ```js
    if (!await page.evaluate(() => matchMedia("(min-width: 1024px)").matches)) throw new Error("1024 이상용 화면이 아님");   // 찍으려는 규칙으로 바꾼다
    ```
- **대처 0(로그인 관리자 화면에서는 실패, 넓은 표 없는 로컬·단순 화면만):** 폭은 그대로 1440, `deviceScaleFactor` 1에 `mobile: true`를 준다. 휴대폰 에뮬레이션은 사이트 배율을 1로 덮어쓴다(Chromium `dev_tools_emulator.cc`의 `EnableMobileEmulation()`이 `SetZoomFactorOverride(1)`을 부른다).
  ```js
  await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: true });
  await page.cdp("Emulation.setScrollbarsHidden", { hidden: true }).catch(() => {});   // 오른쪽 끝 덮는 스크롤바를 지운다
  ```
  2026-12-20 실측(Ego Lite, 사이트 배율 80% 로컬 페이지): `mobile: false`면 `[innerWidth, devicePixelRatio]`가 `[1800, 0.8]`, 그림 2250×1406이었고, `mobile: true`면 `[1440, 1]`, 그림 1440×900, 타일 판정 통과였다. 창 높이를 3200으로 키운 긴 캡처도 1440×3200으로 맞았다. 가로로 넘치지 않는 페이지는 뷰포트 메타가 없어도 1440 배치였고(980 배치 아님), 글자 크기(16px)와 `(hover:hover)`·`(pointer:fine)`은 그대로였다. 부작용: 스크롤바가 덮는 방식으로 바뀌어 오른쪽 끝에 회색 막대가 그려진다(위 `setScrollbarsHidden`으로 지움).
  - **문서가 가로로 1440을 넘치면(넓은 표) 축소되어 찍힌다.** 휴대폰 에뮬레이션은 내용 폭에 맞춰 줄이므로 `innerWidth`가 내용 폭이 된다(2026-12-20 실측, 배율 100% 프로필, 뷰포트 메타 있음: 2400 폭 내용이면 `innerWidth` 2400, 그림 2400×1500. 1440 화면을 0.6배로 줄인 것과 같다. `mobile: false`면 1440×900). `innerWidth`가 1440이 아니면 대처 1·2로 간다.
  - **좌표 클릭은 여전히 배율만큼 어긋난다**: (60, 620)을 누르면 (48, 496)에 맞았다. `mobile: true`라서다. 좌표를 배율로 나눠 보내거나(`SKILL.md` 3절) 아래처럼 DOM으로 누른다.
  - **실패 사례: 로그인 관리자 페이지에서 축소 배치됐다.** 사이트 배율 80% 프로필의 로그인한 관리자 목록 화면(넓은 표)에서 대처 0이 `innerWidth` 2400으로 축소 배치됐고, 같은 화면을 대처 2(1152, dsf 1.25)로 맞추자 1440×900 그림으로 정상이었다(2026-12-21 스킬 피드백 보고 기준). **관리자 화면(넓은 표·로그인 화면)은 대처 2부터 한다.** 대처 0을 쓴 화면은 찍은 뒤 `innerWidth`와 그림 폭을 확인하고, 어긋나면 대처 1·2로 간다. 보고 한 줄의 방식에는 「mobile 에뮬레이션(배율 N% 프로필)」이라고 적는다.
- **대처 1:** 배율 100%인 프로필(또는 그 사이트 배율을 100%로 되돌린 프로필)에서 찍는다. 로그인이 필요하면 사용자에게 그 사이트 배율을 100%로 되돌려 달라고 한다.
- **대처 2:** 폭과 높이를 `1440×배율`·`높이×배율`(80%면 1152·720), `deviceScaleFactor`를 `1/배율`로 맞추고(위 `fit`) **CDP `Page.captureScreenshot`으로 찍는다.** `innerWidth`가 1440이 되고 그림도 1440 폭으로 나와 자르거나 줄이지 않는다.
  ```js
  await fit(1440, 900);
  const { data } = await page.cdp("Page.captureScreenshot", { format: "png" });
  (await import("node:fs")).writeFileSync("/abs/shot.png", Buffer.from(data, "base64"));
  ```
  - **`page.screenshot`은 같은 설정에서 오른쪽과 아래가 빈 넓은 그림을 낸다**(80%면 1800×1125, 내용은 왼쪽 위 1440×900에 제 크기로 그려짐). `deviceScaleFactor`가 틀린 것이 아니니 값을 바꾸지 않는다. 2026-12-24 실측(80% 프로필, 로컬 페이지, 창 높이 900·2200): CDP 그림은 1440×900·1440×2200이고, 넓은 그림의 왼쪽 위를 자른 것과 같았다. `deviceScaleFactor` 1이면 CDP 그림이 1152 폭으로 작게 나온다. 90% 프로필과 로그인한 관리자 화면은 재지 않았다.
  - **이미 넓게 찍었으면 요청 폭×높이로 자르기만 한다**(키우거나 줄이지 않는다). **자르기 전에 그림 폭부터 잰다**(`sips -g pixelWidth`): 이미 요청 폭(1440)이고 내용이 오른쪽 끝까지 그려져 있으면 자르지 않는다. 온전한 1440 폭 그림에서 (폭×배율) 영역만 잘라 키워 오른쪽이 잘린 적이 있다(2026-12-20 보고 기준).
  ```sh
  magick shot.png -crop 1440x900+0+0 +repage shot-1440.png   # fit(w, h)에 준 w×h
  ```
  - **폭은 수치로 확인한다.** 그림 폭이 1440이어도 배치 폭은 다를 수 있으니 `page.evaluate(() => [innerWidth, document.documentElement.scrollWidth, document.documentElement.clientWidth])`로 배치 폭을 본다(가로 넘침이 없으면 `scrollWidth`와 `clientWidth`가 같다).
  - **모든 폭(1440 포함)에서 타일 그림을 확인한다.** 보정 뒤 CDP `Page.captureScreenshot`(`fromSurface`)이 화면을 (폭×배율) 간격으로 가로·세로 되풀이한 타일 그림을 냈다. 800·1024에서 먼저 보고됐고(2026-12-19), 90% 프로필 1440 폭에서 창 높이를 문서 높이로 키워 찍을 때도 같은 라운드의 화면 몇 개만 섞여 나왔다(2026-12-20 스킬 피드백 보고 기준). 찍을 때마다 확인한다: 가로는 왼쪽 영역과 (폭×배율) 지점 영역, 세로는 위 80행과 (높이×배율) 지점 80행을 비교해 같으면 타일 그림이다.
    ```sh
    Z=0.9; W=1440; H=$(sips -g pixelHeight shot.png | awk '/pixelHeight/{print $2}')   # H는 찍을 때 준 높이(그림 높이가 더 크면 그 값)
    X=$(awk "BEGIN{print int($W*$Z+0.99)}"); Y=$(printf %.0f "$(echo "$H*$Z" | bc)")   # 폭을 내려(Math.floor) 찍었으면 +0.99를 +0.01로
    magick shot.png -crop 200x80+0+0 +repage a.png; magick shot.png -crop 200x80+${X}+0 +repage b.png
    magick compare -metric AE a.png b.png null: 2>&1   # 0이면 가로 타일
    magick shot.png -crop ${X}x80+0+0 +repage c.png; magick shot.png -crop ${X}x80+0+${Y} +repage d.png
    magick compare -metric AE c.png d.png null: 2>&1   # 0이면 세로 타일(Y가 그림 높이보다 크면 비교 안 함)
    ```
    타일 그림이면 왼쪽 위 한 칸((폭×배율)×(높이×배율), 1440·90%면 1296×(0.9×높이))이 온전한 한 장이다. 그 영역만 잘라 폭으로 키운다(하얀 칸이 아니라 내용이 다 들어왔는지 열어 본다). 안 되면 대처 1(배율 100% 프로필)로 찍는다.
    ```sh
    magick shot.png -crop ${X}x${Y}+0+0 +repage tile.png && sips --resampleWidth $W tile.png --out shot-$W.png
    ```
- **클릭은 DOM으로 누른다.** 대처 2로 보정한 뒤 `page.click`·좌표 클릭이 위쪽으로 어긋나 화면 아래쪽에서 위 행을 눌렀다(2026-12-19 스킬 피드백 보고 기준. 2026-12-23 80% 프로필 로컬 화면에서는 대처 2의 `page.click`이 맞았고, 배율로 나누면 빗나갔다). 배율 프로필에서는 `page.evaluate((sel) => document.querySelector(sel).click(), SEL)`이나 요소에 포커스를 준 뒤 키보드 Enter로 누르고, 누른 뒤 열린 화면을 다시 읽어 맞는 행이 열렸는지 확인한다.
- **clip 좌표 단위:** `screenshot({ clip })`·CDP `clip`은 CSS px(페이지 좌표)로 받는데, 배율이 걸리면 그림은 장치 px로 그려져 둘이 어긋난다. 배율이 걸린 프로필에서는 `clip`으로 자르지 말고, 찍은 그림을 열어 잰 픽셀 값으로 자른다(위 `magick`).
- **그림이 비거나 일부만 그려지면 raw CDP로 찍는다.** 배율 프로필에서 에뮬레이션 뒤 `page.screenshot`이 오류 없이 빈 그림(90%, 스크롤하며 찍을 때)이나 위 일부만 그리고 나머지가 흰 그림(80%, 위 160px만)을 낸다. 이때 CDP `Page.captureScreenshot`(`fromSurface: true`)은 에뮬레이션 폭(80%면 1152)으로 제대로 찍혔고, 그 그림을 1440 폭으로 키워 썼다. 이 CDP 호출이 시간 초과면 `page.cdp("Page.bringToFront")` 뒤 다시 찍되, 시간 초과 뒤 처음 찍힌 그림은 버리고 한 장 더 찍는다(확대돼 왼쪽 위만 찍힐 수 있다. 재시도 함수 `shoot`는 `long-capture.md` 「캡처가 멈추거나 시간 초과일 때」. ego Page에는 `bringToFront()`가 없다). 찍은 뒤 흰 영역 비율을 본다(`SKILL.md` 4절).
  ```js
  const fs = await import("node:fs");   // top-level await가 있는 라운드에서는 require가 안 된다
  const { data } = await page.cdp("Page.captureScreenshot", { format: "png", fromSurface: true });
  fs.writeFileSync("/abs/shot.png", Buffer.from(data, "base64"));   // 대처 2로 맞췄으면 이미 1440 폭. deviceScaleFactor 1로 찍어 1152가 나왔으면 sips --resampleWidth 1440
  ```
- **끝내 폭이 안 맞으면** 폭 고정을 포기하고 화면 그대로 캡처하고, 보고에 「배율 N% 프로필, 1440 아님」이라고 적는다.
