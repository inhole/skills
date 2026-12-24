# compare: 필요할 때만 읽는 것

`reference.md`가 이 파일을 가리킬 때 그 절만 읽는다.

## 왜 Playwright인가
compare의 전·후 자동 캡처는 재현성(가짜 응답·시계 고정·같은 창 크기·가림)을 위해 Playwright를 쓴다. 사람이 보는 확인·로그인이 필요한 실제 화면 확인은 ego-browser(ui-ux-polish)로 한다.

## after 시제품
코드 수정 전에 「바뀐 뒤」를 보이려면 지금 작업 트리를 건드리지 않고 임시 작업 공간에 시제품을 만들어 띄운다.
1. 임시 작업 공간: `git worktree add -b proto/<주제> ../<저장소>-proto <기준 커밋>` → 그 폴더에서 의존성 설치·로컬 설정(`.env` 등) 복사.
2. 시제품을 고치고 「지금」과 다른 포트로 띄운다(예: `PORT=3001 npm run dev` 또는 `npm run dev -- --port 3001`). `base_url_after`(여러 앱이면 `apps.<앱>.after`)를 그 주소로 적는다.
3. 캡처·비교·렌더가 끝나면 앱을 끄고 `git worktree remove ../<저장소>-proto` → `git branch -D proto/<주제>`. 시제품은 커밋·푸시하지 않고, 실제 수정은 승인 뒤 원래 작업 브랜치에서 한다.

## 긴 화면·안쪽 스크롤
- 본문이 안쪽 스크롤 상자인 화면(사이드바 + `main` 스크롤): 먼저 `"fullPage": true`만(창 높이에 묶인 `main`은 창과 같이 길어진다), 잘리면 `"css": "main{overflow:visible!important}"`를 더한다. 본문이 비어 찍히면 `fullPage`를 빼고 `"height": <main의 scrollHeight + 머리 높이>`로 창 높이를 직접 준다.
- `height`를 900보다 크게 주면 `min-height:100vh`·`height:100vh` 레이아웃은 그 높이까지 늘어난다(창이 그 높이라서 정상). 원래 높이 그대로 아래를 더 보려면 `"css": ".app{min-height:0!important}"`처럼 풀거나 `height` 대신 `fullPage`를 쓴다.

## 되풀이되는 줄 간격 재기
바뀐 뒤 화면에서 아래 코드를 돌린다(`page.evaluate`나 개발자 도구, 선택자는 한 줄에 놓인 카드와 그 사본 모두). 왼쪽부터 이웃 간격(px)이 나오고, 1px 넘게 다른 값이 있으면 어긋난 것이다. 세로 줄은 `left`·`right`를 `top`·`bottom`으로 바꾼다. 사본 없이 카드를 옮겨 잇는 줄은 이음매가 생긴 뒤(한 바퀴 흐른 뒤)에 잰다.
```js
[...document.querySelectorAll('카드 선택자')].map(e => e.getBoundingClientRect()).sort((a, b) => a.left - b.left)
  .map((r, i, all) => Math.round(r.left - all[i - 1]?.right)).slice(1)
```

## 리포트 함께 게시
`--report`로 만든 리포트를 문서와 함께 게시할 때는 `{file_path:<문서>, root:<결과>, files:{"report/index.html","before/*.png","after/*.png","diff/*.png"}}` 배치를 지킨다(리포트가 `../after` 상대 경로를 씀, 리포트의 Google Fonts만 외부 허용). 리포트 안의 U+FFFD 글자는 compare.mjs가 같은 뜻의 이스케이프로 바꿔 두므로 게시에서 거절되지 않는다.

## 외부 도메인 막기
- 환경 변수 `CAPTURE_HOST_RULES`: Chrome `--host-resolver-rules` 값(쉼표 구분)으로 외부 도메인을 막거나(`~NOTFOUND`) 돌린다. 예: `"MAP *.ads.example ~NOTFOUND, MAP api.example 127.0.0.1"`.

## 로그인·가짜 응답
- `routes` 가짜 API 응답: `{"/api/orders": "fixtures/orders.json"}`(파일 경로는 screens.json 기준). 그 화면에서 로컬 앱 출처의 같은 경로(쿼리 무시) 요청에 파일 내용을 JSON(200)으로 돌려주고, 찍은 뒤 푼다. 개발 프록시를 거치는 같은 출처 `/api` 요청도 잡는다. 원격 before에는 쓰지 않는다(경고 후 무시).
- `login`: 로컬은 `start`로 가서 `?fixture_account=<account>` 링크를 누르는 시험 로그인. 원격은 `local/.auth/<이름>.json` 세션으로 `login_start`에 가서 돌아오는지 본다(`--save-auth <주소>`로 저장, 권한 600, 복사·게시 금지).
- `warmup`(전역): 첫 진입에 자동 로그인을 확인하며 빈 화면을 그리는 앱용. `true`(또는 경로)면 창마다 첫 화면 전에 기준 주소를 열고 네트워크가 잠잠해질 때까지(최대 5초) 기다린다.
- `cookies` 화면 열기(`goto`) 전에 넣을 쿠키: `[{"name": "signed_in", "value": "1"}]`. 쿠키 없으면 SSO로 넘기는 앱용. `domain`·`url`이 없으면 그 쪽 앱 주소, 다른 칸은 Playwright `addCookies` 형식. 같은 창 뒤 화면에도 남는다. 실제 세션 값 금지.
