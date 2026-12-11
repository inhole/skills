# compare: 비교 시안 (지금 → 바뀐 뒤)

`local/local.md`가 있으면 먼저 읽고(회사 스택·원격 세션 절차), 없으면 `kinds/compare/local-setup.md`(가짜 데이터·온보딩). 캔버스를 청받았을 때만 `kinds/compare/canvas.md`.
의존성: 처음 한 번 `npm ci --prefix <스킬 폴더>`(playwright·reg-cli). 브라우저는 설치된 Chrome headless(번들을 쓰려면 `CAPTURE_CHANNEL=chromium`, `PLAYWRIGHT_BROWSERS_PATH=./.browsers npx playwright install chromium-headless-shell`).
compare의 전·후 자동 캡처는 재현성(가짜 응답·시계 고정·같은 창 크기·가림)을 위해 Playwright를 쓴다. 사람이 보는 확인·로그인이 필요한 실제 화면 확인은 ego-browser(ui-polish)로 한다.

## 순서
1. 「바뀐 뒤」 앱을 로컬에 띄운다. 「지금」은 로컬 기준 커밋이나 `local/remotes.json`에 적힌 원격 출처.
2. `screens.json` 작성 → `python3 render.py compare --screens <screens.json>`로 검증(종료 2면 칸 고침).
3. 캡처: `node kinds/compare/capture.mjs <screens.json> --out <결과> [--only before|after] [--settle-ms <ms>]` → `<결과>/before|after/<id>.png`. 4xx 화면은 건너뛰어 「새로」·「없어짐」이 된다. 화면마다 `png 1440x900 doc 1440x900 vp 1440 scale 1`(그림 px·문서 CSS px·레이아웃 폭·배율)을 한 줄에 적는다. `vp`가 `width`와 다르면 `<meta name="viewport">`가 없거나 배율이 바뀐 것이다.
4. 비교: `node kinds/compare/compare.mjs <결과>` → `diff/`, `compare.json`(changed·new·deleted·passed, 바뀐 곳 상자). reg-cli HTML 리포트(`report/index.html`, 열지 않음)는 사용자가 겹쳐 보기 리포트를 청할 때만 `--report`로 만든다(없이 돌리면 지난 `report/`를 지운다).
5. data.json에는 글만: 항목 `id`를 screens `id`와 맞추고 제목·이유·수용 기준·심각도. asis/tobe는 비운다(적으면 그 값이 이김). 안 바뀐 화면 항목은 빠지고, 캡처와 무관한 항목(목업 `tobe.html`)은 남는다.
6. 렌더: `python3 render.py compare <data.json> --from-compare <결과> -o <문서.html>`(= `kinds/compare/build.py` 같은 옵션). 「겹쳐 보기 리포트」 부록(개수·리포트 링크·diff 이미지)은 결과 폴더에 `report/index.html`이 있을 때(`--report`)만 맨 아래에 붙는다.
7. 문서 경로·크기를 보고. 문서는 이미지를 품은 한 파일이라 그대로 게시한다. `--report`로 리포트를 함께 게시할 때만 `{file_path:<문서>, root:<결과>, files:{"report/index.html","before/*.png","after/*.png","diff/*.png"}}` 배치를 지킨다(리포트가 `../after` 상대 경로를 씀, 리포트의 Google Fonts만 외부 허용). 리포트 안의 U+FFFD 글자는 compare.mjs가 같은 뜻의 이스케이프로 바꿔 두므로 게시에서 거절되지 않는다.

자동이 막히면(세션 끝남·앱이 안 뜸·선택자 안 맞음) 손으로 찍은 캡처로 대신하지 않고 멈춰서 막힌 곳을 보고한다.

## after 시제품
코드 수정 전에 「바뀐 뒤」를 보이려면 지금 작업 트리를 건드리지 않고 임시 작업 공간에 시제품을 만들어 띄운다.
1. 임시 작업 공간: `git worktree add -b proto/<주제> ../<저장소>-proto <기준 커밋>` → 그 폴더에서 의존성 설치·로컬 설정(`.env` 등) 복사.
2. 시제품을 고치고 「지금」과 다른 포트로 띄운다(예: `PORT=3001 npm run dev` 또는 `npm run dev -- --port 3001`). `base_url_after`(여러 앱이면 `apps.<앱>.after`)를 그 주소로 적는다.
3. 캡처·비교·렌더가 끝나면 앱을 끄고 `git worktree remove ../<저장소>-proto` → `git branch -D proto/<주제>`. 시제품은 커밋·푸시하지 않고, 실제 수정은 승인 뒤 원래 작업 브랜치에서 한다.

## screens.json
```json
{ "base_url_before": "http://localhost:3000", "base_url_after": "http://localhost:3001",
  "apps": { "admin": { "before": "https://staging.example.com", "after": "http://localhost:3101" } },
  "logins": { "admin": { "start": "/login", "account": "admin" } },
  "freeze_time": "2026-01-15T10:00:00+09:00",
  "screens": [ { "id": "order-refund", "app": "admin", "url_before": "/orders/1", "url_after": "/orders/2", "width": 1440,
      "login": "admin", "click": ["button:has-text('환불')"], "wait": "text=환불 금액", "clip": ".refund-panel",
      "mask": [".member-name"], "actions": [{"text": [".order-no", "ORD-0000"]}] } ] }
```
- after는 로컬(`localhost`·`127.0.0.1`)만. before는 로컬 또는 `local/remotes.json`의 출처(파일이 없으면 원격 모두 거부). 원격에는 GET·HEAD만 보낸다.
- `url`(두 쪽 같음) 또는 `url_before`·`url_after`. 한 앱이면 `base_url_*`, 여럿이면 `apps`와 화면별 `app`.
- `width` 1440(높이 900)·390(844). `wait` 선택자·ms·`"networkidle"`(최대 5초, 넘으면 경고 후 찍음). 기본은 `load`까지만 기다린다. `click` 찍기 전 누를 선택자. `clip` 그 요소만.
- `css` 찍기 전 넣을 스타일. `fullPage: true` 창을 내용 높이까지 키움(안쪽 스크롤 상자 포함). `height` 창 높이 직접(창을 처음부터 그 높이로 연다).
- `actions` 순서대로: `{"fill":[선택자,값]}`·`{"click":선택자}`·`{"text":[선택자,예시 값]}`·`{"wait":ms}`.
- `mask` 비교에서 뺄 영역. 두 쪽 상자를 합쳐 자홍색으로 칠한다.
- `routes` 가짜 API 응답: `{"/api/orders": "fixtures/orders.json"}`(파일 경로는 screens.json 기준). 그 화면에서 로컬 앱 출처의 같은 경로(쿼리 무시) 요청에 파일 내용을 JSON(200)으로 돌려주고, 찍은 뒤 푼다. 개발 프록시를 거치는 같은 출처 `/api` 요청도 잡는다. 원격 before에는 쓰지 않는다(경고 후 무시).
- 화면 한 장의 순서: `goto`(load) → `css` → `click` → `actions` → `wait` → `--settle-ms` → `fullPage` → 찍기(`clip`). `height`는 창을 열 때 정해진다. `wait`는 `click`·`actions` **뒤에** 보므로 동작이 바꾼 **뒤**의 상태(새 패널 글자 등)를 기다리게 쓴다. 동작 전에 기다려야 하면 `actions` 맨 앞에 `{"wait": ms}`를 둔다.
- 본문이 안쪽 스크롤 상자인 화면(사이드바 + `main` 스크롤): 먼저 `"fullPage": true`만(창 높이에 묶인 `main`은 창과 같이 길어진다), 잘리면 `"css": "main{overflow:visible!important}"`를 더한다. 본문이 비어 찍히면 `fullPage`를 빼고 `"height": <main의 scrollHeight + 머리 높이>`로 창 높이를 직접 준다.
- `login`: 로컬은 `start`로 가서 `?fixture_account=<account>` 링크를 누르는 시험 로그인. 원격은 `local/.auth/<이름>.json` 세션으로 `login_start`에 가서 돌아오는지 본다(`--save-auth <주소>`로 저장, 권한 600, 복사·게시 금지).
- `height`를 900보다 크게 주면 `min-height:100vh`·`height:100vh` 레이아웃은 그 높이까지 늘어난다(창이 그 높이라서 정상). 원래 높이 그대로 아래를 더 보려면 `"css": ".app{min-height:0!important}"`처럼 풀거나 `height` 대신 `fullPage`를 쓴다.
- `freeze_time`: 브라우저 시각 고정. 애니메이션·커서는 늘 끄고, 창은 `prefers-reduced-motion: reduce`로 연다. 차트 진입 애니메이션처럼 JS로 도는 것이 덜 그려진 채 찍히면 `--settle-ms 1500`(모든 화면에 찍기 직전 기다림)을 준다.
- `wait` 선택자가 30초 안에 안 나오거나 `click`(`actions` 안 포함) 대상이 30초 안에 없거나 누를 수 없으면 경고를 남기고 그대로 진행해 찍은 뒤 다음 화면으로 간다. 보고에 경고 줄을 적는다.
- `cookies` 화면 열기(`goto`) 전에 넣을 쿠키: `[{"name": "signed_in", "value": "1"}]`. 쿠키 없으면 SSO로 넘기는 앱용. `domain`·`url`이 없으면 그 쪽 앱 주소, 다른 칸은 Playwright `addCookies` 형식. 같은 창 뒤 화면에도 남는다. 실제 세션 값 금지.
- 환경 변수 `CAPTURE_HOST_RULES`: Chrome `--host-resolver-rules` 값(쉼표 구분)으로 외부 도메인을 막거나(`~NOTFOUND`) 돌린다. 예: `"MAP *.ads.example ~NOTFOUND, MAP api.example 127.0.0.1"`.

## data.json
```json
{ "title": "화면 제목", "ticket": "PROJ-1", "date": "YYYY-MM-DD", "spec": "스펙 이름", "spec_href": "obsidian://… (http 금지)",
  "summary": { "scope": "범위", "prs": "PR", "schedule": "일정", "notes": ["주의"] },
  "decisions": [ { "id": "D1", "question": "물을 것", "options": ["안 A", "안 B"], "recommend": "안 A" } ],
  "items": [ { "id": "1", "severity": "높음 | 중간 | 낮음 | 변경 | 새 기능", "title": "항목", "why": "이유",
      "acceptance": ["AC1. Given … Then …"],
      "asis": { "image": "경로.png", "caption": "어디·폭", "highlight": {"x": 10, "y": 20, "w": 15, "h": 5} },
      "tobe": { "html": "<div class=\"mk\">…</div>", "caption": "목업 설명" } } ] }
```
- `title`은 렌더한 문서의 `<title>`과 머리 제목이 된다. 게시할 때 넘기는 title 인자는 HTML에 `<title>`이 있으면 쓰이지 않으므로, 원하는 제목은 data.json `title`에 적는다.
- 필수: `title`, `items`, 항목마다 `id`·`title`. `id` 중복·모르는 `severity`·최상위의 모르는 칸은 오류(종료 2).
- asis·tobe는 `image` 또는 `html`, 둘 다 없으면 「캡처 없음」. `highlight`는 이미지 대비 퍼센트, 객체 또는 배열.
- 목업 조각 클래스: `mk` 카드, `mk-big` 큰 금액, `mk-sub` 회색 작은 글, `mk-btn` 버튼, `mk-new` 새로 생김(파랑 점선), `mk-tbd` 문구 미정(노랑 점선), `mk-del` 빠짐(빨강 취소선). 색은 클래스로만, 인라인 style은 크기·여백만. 요소를 모두 닫고 `{{`를 쓰지 않는다.
- 캡처는 가로 1200 JPEG q70으로 자동 축소(macOS `sips`). 가능하면 1440 이하 창으로 찍는다.
