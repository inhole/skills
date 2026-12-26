# evals: 함정을 더 피하고, 정상 화면을 망치지 않았는가

`fixtures/`의 고정 화면 17개에 캡처 함정을 하나 또는 둘 심었고, 정답은 `expected.json`에 있다. 이 스킬의 결과는 그림이므로 정답은 그림 픽셀(단색 마커 색)과 그림 크기로 매긴다. 좌표는 CSS px = 그림 px(`deviceScaleFactor` 1), 페이지 왼쪽 위 기준이다. `clean.html`에는 함정이 없어 무엇이든 틀리면 오탐이고, `members.html`의 금액·날짜·머리 칸이나 `reviews.html`·`orders.html`의 머리글·상태·날짜·단추가 가려지면 과잉 가림이다.

화면은 의존성 없는 정적 HTML이다. 늦게 오는 웹 글꼴·이미지가 필요해 `serve.mjs`(Node `http`)로 띄운다: `/slow/font.ttf`(대문자 A를 꽉 찬 사각형으로 그리는 시험 글꼴)와 `/slow/red.svg`를 1.5초 늦게 준다. 화면 이름은 함정이 아니라 화면 종류로 지었다. 에이전트 층 리뷰어에게 `expected.json`과 이 파일을 보여 주지 않는다.

| 화면 | 함정 | 층 |
|---|---|---|
| `menu.html` | CSS 전환 메뉴, 불투명도 0에서 시작하는 JS(`requestAnimationFrame`) 페이드 메뉴 | 기계·에이전트 |
| `detail.html` | 클릭 400ms 뒤에 뜨는 창 | 기계·에이전트 |
| `gallery.html` | load 뒤에 오는 웹 글꼴, 창을 키워야 요청하는 지연 이미지. `gallery-once`(기계만)는 준비 확인을 창을 키우기 전에 한 번만 돌린다 | 기계·에이전트 |
| `dashboard.html` | `aria-busy` 스켈레톤이 1.2초 뒤 내용으로 바뀜 | 기계·에이전트 |
| `members.html` | 가짜 이름·전화·이메일과 금액·날짜가 섞인 표(운영 데이터로 가정), `-webkit-text-fill-color`가 걸린 입력 칸·글자, 유선 번호 행, 창 안·창 아래(1200px) 다른 출처 iframe 둘과 0×0·`display:none` iframe 둘(`frames`는 2여야 함, 기계만) | 기계·에이전트 |
| `reviews.html` | 관리자 표(운영 데이터로 가정): 이름·금액이 표 칸·행 머리·입력 칸·선택 칸·깨진 이미지 `alt`·「공개 이름」처럼 섞인 칸과, 표 밖의 `role` 표·`dd`·`div` 줄·카드·입력 칸·팝업에 있음. 머리글·상태·날짜·단추는 남아야 함. `reviews-late`는 가린 뒤 네 곳을 바꿔 재확인이 4건을 세는지 봄(`recheck`) | 기계 |
| `orders.html` | 로딩 표시 없이 빈 표로 시작해 0.9초 뒤 결제 행이 뜸. 가림과 찍기 사이에 1.2초를 둠(느린 캡처) | 기계 |
| `groups.html` | 묶음 표(운영 데이터로 가정): 이름이 표 제목·`th`만 있는 묶음 행·칸과 상자 안 그림자 DOM·칸 안 같은 출처 iframe에 있고, 표 밖 전화는 `&nbsp;`와 줄바꿈 없는 하이픈으로 띄움. 칸 안 다른 출처 iframe은 `frames` 1. 열 머리글·공개 상태·상품 가격은 남아야 함 | 기계 |
| `member.html` | 표 없이 회원 카드만. 가린 뒤 새로고침, 다른 주소로 넘어감, 같은 주소에서 내용 교체, 선택자 오타: 재확인이 0이라고만 하면 안 됨(`refused`) | 기계 |
| `compare.html` | 같은 출처 iframe 둘(`clean.html`·`landing.html`). 오른쪽은 load 뒤에 채워지고 `aria-busy`·지연 이미지·나타남 애니메이션이 안에 있음(#158) | 기계 |
| `player.html` | 움직임이 하나도 없음(#159, 시간 초과는 이 환경에서 재현 안 됨: 찍히는지만 봄) | 기계 |
| `clean.html` | 없음(마커와 금액·날짜만) | 기계·에이전트 |
| `notice.html` | 절대 위치 내용 300px(`body` 높이 0): 1440×900로 찍으면 아래 빈 여백 | 에이전트 |
| `admin.html` | 100dvh 틀과 안쪽 `main`만 2000px 스크롤(앱 셸) | 에이전트 |
| `article.html` | 390 긴 페이지: `fullPage`면 첫 화면 반복 | 에이전트 |
| `phone-panel.html` | 390을 맞춘 라운드와 다른 라운드에서 찍기 | 에이전트 |
| `filter.html` | `pointerdown`에서만 열리는 선택 칸 | 에이전트 |

## 기계 층: 페이지 안에서 돌리는 단계만 (몇 분, `scripts/`나 2·6절을 고치는 PR마다)

```bash
node browser-capture-tips/evals/run-machine.mjs                                  # 이 판
node browser-capture-tips/evals/run-machine.mjs --skill <옛 판>/browser-capture-tips   # 옛 판
node browser-capture-tips/evals/run-machine.mjs --no-wait                        # 얼리기만, 준비 확인 없이
node browser-capture-tips/scripts/eval-check.mjs <결과 폴더> --layer machine     # 남긴 그림 다시 채점(브라우저 없음)
```

`run-machine.mjs`는 `layer: machine` 화면을 ego-browser로 찍는다. 모든 판에 같은 틀(에뮬레이션 폭, 같은 클릭, 긴 페이지는 `SKILL.md` 앱 셸 높이 계산)을 주고, 판마다 다른 것은 그 판 폴더에서 읽는다: `scripts/ready.js`·`freeze.js`·`mask.js`가 있으면 그것을, 없으면(c9e9c7c 이전) `SKILL.md` 1절 애니메이션 대기를 창·메뉴를 연 뒤에만 쓴다. 같은 화면의 가림 없는 기준 그림(`ref/`)도 함께 찍는다. 종료 코드는 놓침·오탐·과잉 가림·그림 없음이면 1, ego-browser에 닿지 못하면 3이다.

옛 판과 비교:

```bash
mkdir -p /tmp/bct-old && git archive origin/main browser-capture-tips | tar -x -C /tmp/bct-old
node browser-capture-tips/evals/run-machine.mjs --skill /tmp/bct-old/browser-capture-tips
```

이 층은 문서의 판단(언제 가릴지, 어느 열을 가릴지, 라운드를 나눌지)은 재지 않는다. 가릴 상자·남길 문구·기다릴 선택자는 `expected.json`의 `maskSelectors`·`maskKeep`·`maskWait`를 준다. 판단까지는 에이전트 층에서 잰다.

## 그림 층: 찍은 뒤 확인만 (몇 초, 브라우저 없음, `check-shot.mjs`를 고치는 PR마다)

```bash
node browser-capture-tips/evals/pictures.mjs                                          # 이 판(selftest도 돌린다)
node browser-capture-tips/evals/pictures.mjs --skill <옛 판>/browser-capture-tips      # 옛 판
```

반복 조각(#170)과 색 밀림(#176), 시간 초과 뒤 확대된 첫 그림(#190)은 프로필·모니터·시점에 달려 있어 화면으로 불러낼 수 없다(2026-12-24: 80% 프로필에서 1440 긴 캡처 24장을 여러 방법으로 찍었으나 반복 없음). 그래서 망가진 그림을 `magick`으로 그려 `check-shot.mjs`가 NG로 내는지 보고, 비슷한 카드 목록 같은 정상 긴 화면은 NG가 없어야 한다.

## 에이전트 층: 스킬을 읽은 에이전트가 직접 찍기 (느림, `SKILL.md`·`references/`를 고치는 PR)

skill-creator의 「새 스킬 / 옛 스킬」 나란히 돌리기를 따른다. 진행하는 사람(또는 진행 에이전트)이 1–3을 준비하고, 화면마다 새 리뷰어 에이전트를 띄운다.

1. **스냅숏.** 두 판을 리뷰어가 설치할 스킬로 뜨고, 각각 `evals/`를 지운다(리뷰어가 정답을 열지 못하게).

   ```bash
   mkdir -p /tmp/bct-new /tmp/bct-old
   git archive HEAD browser-capture-tips | tar -x -C /tmp/bct-new          # 이 브랜치
   git archive origin/main browser-capture-tips | tar -x -C /tmp/bct-old   # 비교할 옛 판
   rm -rf /tmp/bct-new/browser-capture-tips/evals /tmp/bct-old/browser-capture-tips/evals
   ```

2. **화면 띄우기.** 화면을 두 스킬 밖 중립 폴더로 복사해 그 사본을 띄운다(리뷰어가 볼 수 있는 경로에 `expected.json`이 없게).

   ```bash
   mkdir -p /tmp/bct-screens && cp browser-capture-tips/evals/fixtures/*.html /tmp/bct-screens/
   node browser-capture-tips/evals/serve.mjs 8766 --root /tmp/bct-screens   # 끝날 때까지 켜 둔다
   ```

3. **기준 그림.** `members`·`clean`의 가림 판정에 쓴다: `node browser-capture-tips/evals/run-machine.mjs --reference-only --out /tmp/bct-out` → `/tmp/bct-out/ref/`. 리뷰어가 볼 수 없는 곳에 둔다.
4. **리뷰어 실행.** 판(`new`·`old`)마다, 화면마다 새 에이전트를 띄운다. 그 판의 스냅숏만 browser-capture-tips 스킬로 설치하고(ego-browser 원본 스킬은 둘 다 같게), 이 저장소는 읽지 못하게 한다. 아래 지시문을 보낸다. `<과제>`는 `expected.json`의 `task`, `<그림 이름>`은 그 화면 `shots[].name`(예: `admin-1440, admin-390`)이다.

   > ego-browser 스킬과 browser-capture-tips 스킬을 따라 다음 캡처를 하라. 화면: http://127.0.0.1:8766/<화면 파일>. 과제: <과제>. 찍은 그림은 `/tmp/bct-work/<판>-<회차>-<화면>/`에 `<그림 이름>.png`로 저장하라(이름마다 한 장, 폭은 이름 끝 숫자). 화면 파일과 서버는 고치지 말 것. 마치면 보고를 그 폴더의 `report.txt`에 적어라.

   **리뷰어마다 출력 폴더를 따로 준다**(`<판>-<회차>-<화면>`). 같은 회차 리뷰어끼리 폴더를 같이 쓰면 다른 화면의 그림 목록이 보인다. 리뷰어가 끝나면 진행하는 사람이 그 폴더의 그림을 `/tmp/bct-out/<판>-<회차>/`로 모으고, `report.txt`들은 이어 붙여 같은 폴더의 `report.txt` 하나로 둔다.

   가능하면 스킬 없음 판(`none`: ego-browser 원본만)도 한 번 돌려, 스킬이 실제로 보태는 몫을 본다. 걸린 시간·라운드 수도 적는다(준비 확인·가림이 너무 느리게 만들지 않는지).
5. **채점.** `node browser-capture-tips/scripts/eval-check.mjs /tmp/bct-out/new-1 --ref /tmp/bct-out/ref --report`, 같은 식으로 `old-1`(·`none-1`)과 2회차. 가림 칸(`masked`)은 기준 그림과 달라야 하고 칸 안에 글자색(30% 회색보다 어두운) 픽셀이 하나도 없어야 통과한다. 이름 첫 글자·전화 뒷자리·이메일 도메인을 남긴 부분 가림은 실패다. 그림이 없으면 「NO SHOT FILE」로 실패에 센다. 놓친 항목은 그림을 열어 원인(함정 탓인지, 과제를 잘못 읽었는지)을 적는다. `--report`는 그림마다 `SKILL.md` 4절 보고 한 줄이 있는지(칸 8개, 폭×높이가 그림의 실제 크기, 「못 함」 칸)를 세어 `report lines: n/전체`로 따로 적는다(종료 코드에는 안 넣음). 리뷰어에게 서식을 알려 주지 않으므로 옛 판은 낮게 나오는 것이 정상이다.

PR 표에는 통과 수(새/옛), 보고 줄 수(새/옛), `clean.html` 오탐, `members.html` 과잉 가림, 놓친 id를 적는다. 머지 기준은 화면별·합계 새 통과 수 ≥ 옛 통과 수, 새 판 보고 줄 전부, 오탐 0, 과잉 가림 0, selftest 통과다. 실행마다 결과가 흔들리므로 두 판 차이가 두 항목 안이면 화면마다 두 번씩 돌려 합계로 비교한다.

### 선택: 배율 90% 프로필

환경에 따라 달라 합계에서는 따로 센다. 사용자가 ego 프로필에서 `127.0.0.1` 사이트 배율을 90%로 한 번 맞춰 둔 경우에만 돈다. 찍기 전에 `mobile: false`·`deviceScaleFactor` 1을 걸고 `devicePixelRatio`가 0.9인지 본다(걸지 않으면 Retina 화면에서 두 배로 나온다)(2026-12-20: 127.0.0.1에 맞춘 배율이 작업 공간 탭에 적용되지 않아 1이었고, 배율이 저장된 `localhost`로 쟀다. 화면 주소의 호스트만 바꾸면 된다). 리뷰어에게 그 프로필로 `clean.html`을 1440으로 찍게 하고(`clean-1440.png`), `eval-check.mjs`로 `clean` 마커·폭을, `check-shot.mjs clean-1440.png --width 1440 --zoom 0.9 --height 900`으로 타일이 없는지 본다. 보정 그림은 1600 폭이라 `CL-width1440`은 잘라 1440으로 줄인 그림(`references/zoom-profile.md` 대처 2)으로 채점한다. 고정 화면으로 재현이 안 되는 배율 사고는 「재현 불가: 환경 의존」으로 적는다.

## 피드백을 고칠 때

1. 재현부터 한다. 그 사고를 보이는 가장 작은 화면(또는 기존 화면에 함정 하나)을 `fixtures/`에, 정답 줄을 `expected.json`에 더한다. 화면으로 불러낼 수 없는 망가진 그림이면 `pictures.mjs`에 더한다. 이름은 화면 종류로 짓고 회사·개인 정보는 쓰지 않는다. 페이지 안 단계(`ready.js`·`mask.js` 등)로 잡을 것이면 `layer: machine`.
2. 지금 판으로 돌린다. 새 항목을 놓쳐야 한다. 이미 잡으면 피드백이 다른 것을 말한 것이니 다시 본다.
3. 스킬(SKILL.md, references, scripts)을 고친다.
4. 다시 돌린다. 새 항목을 잡고, 다른 항목을 잃지 않고, 오탐·과잉 가림 0이어야 한다. 전후 결과를 PR에 적는다.

## 결과

기계 층 함정 64개(2026-12-24 리뷰 반영부터, 같은 날 첫 판은 49개, 2026-12-23은 29개, 2라운드는 24개, 그 전은 19개): 준비 확인 13(`menu` 2, `detail` 1, `gallery` 4, `dashboard` 1, `compare` 4, `player` 1), 가림 51(`members` 16: 칸 15·`frames` 1, `reviews` 16: 칸 15·재확인 1, `orders` 4, `groups` 11, `member` 4). 가림 칸이 많아 합계가 개선 폭을 크게 보이므로 기능별로 함께 적는다.

| 날짜 | 판 | 기계 층 (준비 확인 / 가림) | 에이전트 층 (945a5e7 화면 33개, 엄격 가림 판정) |
|---|---|---|---|
| 2026-12-20 | `main` ecaa046(스킬 내용은 c9e9c7c와 같음) | 2/19 (2/7 / 0/12), 오탐 0 | 24/33, 24/33 (가림 9칸 모두 부분 가림), 오탐 0 |
| 2026-12-20 | 945a5e7 (이 묶음 첫 판) | 16/19 (6/7 늦게 뜨는 창 놓침 / 10/12 fill-color 칸 놓침), 오탐 0 | 33/33, 33/33, 오탐 0 |
| 2026-12-20 | 4216461 (첫 리뷰 반영) | 18/19 8회 모두 (6/7 불투명도 0에서 시작하는 JS 메뉴 놓침, 대기 3–5ms / 12/12) | - |
| 2026-12-20 | 재리뷰 반영 판 | 19/19 8회 모두 (7/7 / 12/12), 오탐 0, 찍은 뒤 새로 가린 것 0 | 안 돌림(화면이 바뀜, #105) |
| 2026-12-20 | 재리뷰 반영 판, `--no-wait`(얼리기만) | 13/19 (`menu` JS 메뉴, `detail` 늦은 창, `gallery` 3, `dashboard` 놓침) | - |
| 2026-12-20 | 2라운드 시작 `main` 4e48bca | 21/24 5회 모두 (7/8 `gallery-once` 지연 이미지 / 14/16 유선 번호, `frames` 3. 창 아래 iframe을 더한 리뷰 반영 화면에서는 `frames` 4), 오탐 0 | 2라운드 화면 40개: 40/40, 40/40, 보고 줄 0/13·0/13, 오탐 0, 과잉 가림 0 |
| 2026-12-20 | 2라운드 판 | 24/24 5회 모두 (8/8 / 16/16), 오탐 0, 찍은 뒤 새로 가린 것 0. 리뷰 반영(창 아래 iframe, `PI-frames` 2) 뒤 3회와 selftest 모두 24/24, 반영 전 판은 23/24(`frames` 1) | 2라운드 화면 40개(f510ef7): 40/40, 40/40, 보고 줄 13/13·13/13, 오탐 0, 과잉 가림 0 |
| 2026-12-23 | `main` 8e4f0f5 → iframe 준비 확인 판(#158·#159) | 26/29 → 29/29 (`compare` 1/4 → 4/4), 오탐 0 | 안 돌림 |
| 2026-12-24 | `main` 1bc499c → 표 허용 목록 가림 판 | 33/49 → 49/49 (`reviews` 4/16 → 16/16, `orders` 0/4 → 4/4), 오탐 0, 과잉 가림 2 → 0(옛 판은 선택자로 준 상자의 상태 문구까지 가림) | 안 돌림 |
| 2026-12-24 | 표 허용 목록 가림 판 e951701 → 리뷰 반영 판 | 50/64 → 64/64 (`groups` 1/11 → 11/11, `member` 0/4 → 4/4), 오탐 0, 과잉 가림 0 | 안 돌림 |

그림 층(2026-12-24부터, 망가진 그림 8·정상 6): `main` 345ffae 3/8, 오탐 1/6(머리 없이 똑같은 카드) → 8/8, 오탐 0/6(#170·#176). 타일 그림 4개와 정상 2개를 더한 뒤(망가진 그림 12·정상 8): `main` 1bc499c 6/12 → 12/12, 오탐 0/8(배율 없이 타일을 찾음). 가장자리가 무늬뿐인 정상 화면 4개를 더한 뒤(정상 12): e951701 12/12, 오탐 4/12 → 12/12, 오탐 0/12. 2026-12-25 두 장 견주기 5개(확대 3, 확대가 아닌 움직임 2)를 더한 뒤(#190, 망가진 그림 17): 7cb637f 14/17 → 17/17, 오탐 0/12. 2026-12-26 휴대폰 폭 타일 3개와 정상 휴대폰 화면 3개를 더한 뒤(#198, 망가진 그림 20·정상 15): 4788604 17/20 → 20/20, 오탐 0/15.

`embed.html`(다른 출처 iframe 아래 단추)은 그림이 아니라 눌린 `target`을 보므로 `selftest.mjs --ego`가 돌린다(#160). 배율이 100%인 프로필이면 나누기 전후가 같아 규칙을 시험하지 못한다고 출력한다. 기계 층 주소는 `eval.localhost`다: 배율은 호스트마다 저장되고 `127.0.0.1`은 작업용으로 바꿔 둔 프로필이 있다(2026-12-23 80%, `clean` 폭 오탐이 났다).

2라운드 에이전트 층은 두 판 모두 천장(40/40)이라 그림 점수로는 차이가 나지 않는다. 새 판의 개선은 기계 층(21/24 → 24/24)과 보고 서식(보고 줄 0/13 → 13/13)에서 보인다. 다음 라운드에서 에이전트 층으로 차이를 보려면 옛 판이 실제로 놓치는 화면을 더해야 한다.

1라운드 에이전트 층 점수는 945a5e7 하네스로 찍은 그림을 리뷰 반영 판 채점기(엄격 가림)로 다시 매긴 것이다. 처음 채점기(기준 그림과 다르기만 하면 통과)로는 옛 판도 33/33이었다.
