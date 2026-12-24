# browser-capture-tips

ego-browser로 화면을 캡처·QA할 때 함께 읽는 보충 스킬이다. ego-browser 원본은 설치할 때마다 덮어쓰므로 고치지 않고, 직접 겪은 캡처 함정을 여기에 모은다.

## 무엇을 하나

- 찍는 순서를 한 라운드에 묶는다: 탭 확인(숨겨졌을 때만 앞으로) → 폭 맞추기 → 안정화(CSS 움직임 얼리기) → 동작 → 준비 확인 → 가리기 → 찍기 → 확인 → 보고 한 줄.
- 1440 폭은 창 크기 조정이 아니라 에뮬레이션(`Emulation.setDeviceMetricsOverride`)으로 맞추고, 찍기 전에 `innerWidth`를 확인한다. 휴대폰 폭(390)은 에뮬레이션이 라운드마다 풀리므로 캡처하는 라운드마다 다시 맞춘다. 짧은 화면의 아래 여백은 높이를 줄이거나 잘라 다시 찍는다.
- 동작 뒤 연 요소를 `waitForSelector`로 기다린 다음 `scripts/ready.js`로 웹 글꼴·이미지(지연 이미지 포함)·`aria-busy`·스켈레톤·스피너·열린 창·메뉴·툴팁 애니메이션(JS 애니메이션 포함)이 끝날 때까지 조건 대기한다(고정 대기·`networkidle` 안 씀). 지연 이미지는 `eager`로 바꿔 창 밖까지 미리 받으므로 긴 캡처도 한 번이면 된다. 같은 출처 iframe 안도 똑같이 기다린다. 숨겨진 탭(프레임을 그리지 않아 캡처가 멈춤)도 알린다.
- `scripts/freeze.js`와 `prefers-reduced-motion`으로 CSS 애니메이션·전환·커서·스크롤바를 얼린다(ui-ux-polish capture.mjs와 같은 값에 스크롤바 숨김을 더하고, 애니메이션은 `animation:none` 대신 길이 0으로 끝 상태에 둔다).
- 운영·실데이터 화면은 `scripts/mask.js`로 개인정보를 가린다: 표는 정한 문구(상태·날짜·단추)만 남기고 모두, 표 밖은 이름·사람별 금액이 나오는 상자를 선택자로 주어, 나머지는 휴대폰·유선 전화·이메일·주민번호 모양을 훑어(그림자 DOM·같은 출처 iframe 포함) 회색 상자로 덮고(배치 유지), 찍은 뒤 같은 기준으로 다시 불러 그사이 나타나거나 다시 그려진 것이 0건인지 확인한다. 못 들어가는 다른 출처 iframe은 문서에 그려진 것(창 아래 포함)을 센다.
- 시계·상대 시각·캐러셀·쿠키 배너는 숨기기(자리 남김)·지우기(자리 없앰)를 구분하고, 시각은 `Date`를 고정한다.
- 찍은 뒤 `scripts/check-shot.mjs`로 폭·빈 그림·흰 비율·아래 빈 배경·타일 그림(배율을 몰라도)·반복 조각(긴 캡처, 모든 폭)·두 장 같음(옅은 차이만 있는 것 구분)·덜 그려진 iframe(`--frames`)·잘라서 열 긴 그림을 한 번에 본다. 통과해도 그림을 열어 대상이 다 들어왔는지 본다. 캡처마다 폭×높이·방식·가림·확인한 것·확인 못 한 것을 보고 한 줄로 쓴다.
- 배율 100% 아닌 프로필, 휴대폰 긴 캡처·안쪽 스크롤 앱 셸·캡처 멈춤, 요소만 찍기(여백·여러 요소), 조작 함정(Radix `pointerdown`, React time 입력 `fill`, 같은 이름 작업 공간, 터치 탭, DOM 수정 뒤 멈춤)은 `references/`에 증상별로 둔다.

## 쓰는 때

ego-browser로 화면 확인·QA·전후 캡처를 할 때. ego-browser 캡처에서 새 함정을 겪으면 이 스킬 이름으로 피드백을 남긴다.

## 필요한 것

- ego-browser(Ego Lite).
- Node.js 18 이상(`scripts/`, 의존성 없음).
- ImageMagick 7 `magick`(`check-shot.mjs`, 타일·흰 비율 판정, 자르기)과 macOS 기본 `sips`(크기 바꾸기). `magick`이 없으면 타일·흰 비율 판정을 건너뛰고 그림을 열어 눈으로 확인한다.

## 파일

- `SKILL.md`: 찍는 순서, 결정표, 1–6절, 보고 한 줄.
- `references/`: `zoom-profile.md`(배율 프로필), `long-capture.md`(긴 캡처·앱 셸·멈춤), `element-capture.md`, `masking.md`(가림 코드·규칙), `dynamic-content.md`, `interaction-pitfalls.md`, `verified.md`(본문 규칙의 확인 기록).
- `scripts/`: 페이지 안에서 돌리는 `ready.js`·`freeze.js`·`mask.js`, 준비 확인을 ui-ux-polish capture.mjs에 붙이는 `ready-setup.mjs`, 찍은 뒤 확인 `check-shot.mjs`, 라운드마다 로그인 계정이 첫 라운드와 같은지 보는 `account.mjs`, evals 채점 `eval-check.mjs`, `selftest.mjs`(`node scripts/selftest.mjs`, `--ego`면 기계 evals까지).
- `evals/`: 함정을 심은 고정 화면과 정답, 옛 스킬과 비교하는 방법(`evals/README.md`).

CDP `Page.captureScreenshot`의 `fromSurface`·`captureBeyondViewport`는 실험 기능이라 Ego Lite 버전에 따라 달라질 수 있다. 그 기능을 쓰는 안내 줄에는 확인한 날짜를 붙여 둔다.

## 스킬 피드백

저장소 루트 README의 「스킬 피드백」을 보세요.
