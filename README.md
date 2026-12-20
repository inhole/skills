# skills

에이전트(Claude Code·Codex)에서 쓰는 스킬과 전역 규칙 문서 모음입니다.

## 스킬

각 폴더가 스킬 하나이고, `SKILL.md`(이름·설명 머리말 + 본문) 형식이라 두 도구에서 같이 쓸 수 있습니다.

### 범용

설정 없이 어느 프로젝트에서나 그대로 씁니다. 프로젝트 규칙은 확장 파일로 더할 수 있습니다(선택).

| 스킬 | 하는 일 | 필요한 것 |
|---|---|---|
| [spec-driven-dev](spec-driven-dev/) | 코드·설정·문서를 고치기 전에 스펙(작은 변경은 간이 스펙)을 내고, 승인과 명시적 착수 지시 뒤 구현·검증·독립 리뷰·완료 보고까지 같은 흐름으로 진행 | 없음 |
| [ui-ux-polish](ui-ux-polish/) | 웹 화면의 UI(보이는 모양)와 UX(업무를 해내는 경험)를 좋게 만듦(옛 이름 ui-polish, ui-review): 화면마다 보기 편함·익히기 편함 판정, 업무 흐름 점검(정보 구조·피드백·실수 막기·단계 수), 필수 점검 유형 D1–D6, 코드 규칙(file:line)과 실제 화면 캡처(대비·터치 영역·넘침·키보드 이동·폼 라벨·콘솔 오류)로 문제를 찾아 심각도별로 보고하고(검토), 프로젝트의 디자인 토큰·컴포넌트 안에서 직접 고친 뒤 전·후 캡처와 측정 비교로 확인(개선, 기본), 새 화면의 디자인 기준(만들기) | Node.js, 화면 단계는 ego-browser(Ego Lite) |
| [artifact](artifact/) | JSON 데이터 한 장으로 늘 같은 모양의 HTML 한 파일 문서를 만듦: 보고서, 화면 변경 비교 시안(자동 캡처·픽셀 비교) | Python 3, 비교 시안은 Node.js·Playwright·reg-cli |
| [repo-review](repo-review/) | 저장소·기능 단위 검토: 앞선 검토·결정과 대조하고 코드와 운영 근거(로그·지표·DB·IaC 읽기 전용)로 구조·돈·보안·성능·운영을 봐 높음·중간·낮음과 노출 상태(운영 중·다음 배포·스위치 뒤·미머지), 추천 순서, 결정 필요가 있는 보고서 한 장으로 냄. 진입점·권한 표를 먼저 만들고, 후보는 작성자가 아닌 쪽이 반박 검증 | git, 운영 근거는 로그·DB 읽기 도구, 형식 검사·evals는 Node.js |
| [research](research/) | 빠른 조사(검색): 모호한 단어는 AI·최신 뜻부터 정하고 틀린 전제는 바로잡고, 검색 모드·예산 기준대로 찾고, 출처를 1차·2차로 나눠 원문까지 따라가 확인한 뒤 주장마다 출처 번호를 단 결론·핵심·주의할 점·출처 형식으로 보고(충돌·못 찾음·예정 표시, 비교는 표). 장문 종합 보고는 deep-research로 넘김 | WebSearch, 웹 페이지 읽기 도구, evals는 Node.js |
| [design-mockup](design-mockup/) | 새 화면 디자인 시안: 방향 카드 3개(추천 포함) → 2안을 정적 HTML로 렌더·점검 → 1440·390 캡처 → 비교판에서 고르면 그 안을 구현 기준(토큰·컴포넌트·상태·수용 기준)으로 넘김 | Node.js, 캡처는 ui-ux-polish·ego-browser, 비교판은 artifact |
| [browser-capture-tips](browser-capture-tips/) | ego-browser 캡처 보충: 1440·휴대폰 폭은 캡처하는 라운드에서 에뮬레이션으로 맞추고, 찍기 전 CSS 움직임을 얼리고 웹 글꼴·지연 이미지·로딩 표시·열린 창 애니메이션이 끝날 때까지 조건 대기, 운영 화면 개인정보 가림, 동적 내용 고정, 찍은 뒤 폭·빈 그림·타일·반복 조각을 스크립트로 확인. 배율 프로필·긴 캡처·앱 셸·조작 함정은 references. 함정을 심은 evals. ego-browser 원본은 고치지 않고 여기에 모음 | ego-browser(Ego Lite), Node.js, ImageMagick(`magick`), macOS `sips` |

### 사내 전용

티켓 폴더·요청 시스템·DB 접속 같은 회사 설정이 있어야 제대로 돌아갑니다. `local/` 설정(커밋 안 함, 형식은 `local.example.md`)이 없으면 경로·접속을 물어봅니다.

| 스킬 | 하는 일 | 필요한 것 |
|---|---|---|
| [ticket-sync](ticket-sync/) | 진행 중인 티켓 하나를 실제 상태와 맞춤: PR·머지·운영 배포(태그와 배포 성공, 브랜치 배포)·되돌림·요청 시스템을 저장소별로 읽기만 해서 확인하고 「현재 상태」 요약·남은 일·완료 조건 체크·status·기록을 티켓 형식에 맞게 고쳐 보고(다시 돌려도 줄이 쌓이지 않음). 여러 티켓은 읽기만 해서 표로 점검. 고정 티켓 evals | git, GitHub CLI, evals는 Python 3 |
| [prod-readonly-extract](prod-readonly-extract/) | 운영 DB 조회·명단 뽑기: 접속 대상·계정 권한을 판정 줄로 확인(허용 목록 밖이면 멈춤), 쿼리·건수 먼저, 한 스냅숏·시간 제한·세션 읽기 전용으로 읽어 필요한 열만 행 수를 기계로 맞춘 엑셀 한 파일로, 보관 기한·추출 기록. 쓰기는 dry-run(연쇄 영향·백업 행 수)까지, 「적용」 한 번은 한 파일에만, 행 수가 맞을 때만 COMMIT하는 가드. 함정 심은 evals | Python 3, DB 클라이언트, evals는 Docker(MySQL 8.4) |
| [request-intake](request-intake/) | 새 요청 접수: 스레드·첨부·요청을 읽고 같은 일감을 찾고 티켓·작업 항목·조사 워커 지시서를 만든 뒤 한 줄 접수 보고 | 없음 |

## 전역 규칙 문서

스킬이 아니라 모든 프로젝트·세션에 늘 적용할 개인 규칙의 예시입니다.

- [docs/global-rules.md](docs/global-rules.md): 언어, 스펙 먼저(spec-driven-dev), 위험도 높음 작업의 독립 리뷰, 병렬 처리, 커밋·요청 시스템 규칙, 브라우저·화면 시안, 브랜치 정리, 메모리와 문서 볼트.
- 쓰는 법: 내 `~/.claude/CLAUDE.md`(Codex는 `~/.codex/AGENTS.md`)에 복사해 `<...>` 자리를 고쳐 씁니다.

## 설치

스킬 폴더를 통째로 복사합니다.

- Claude Code: `~/.claude/skills/<스킬>/` (저장소 단위는 `<저장소>/.claude/skills/<스킬>/`)
- Codex: `~/.codex/skills/<스킬>/` (저장소 단위는 `<저장소>/.agents/skills/<스킬>/`)

```sh
git clone https://github.com/inhole/skills.git
cp -R skills/spec-driven-dev ~/.claude/skills/     # Claude Code
cp -R skills/spec-driven-dev ~/.codex/skills/      # Codex
```

`artifact`는 처음 한 번 그 폴더에서 `npm install`을 실행합니다(비교 시안을 쓸 때만).

## 도구별 차이

- 모든 스킬이 스크립트(Python·Node)와 Markdown만 써서 두 도구에서 같은 방식으로 동작합니다.
- `artifact`의 비교 시안에 있는 「Design 캔버스로 보기」 선택 기능은 claude.ai 아티팩트를 전제로 합니다. 기본 결과물(HTML 한 파일)은 도구와 상관없습니다.

## 폴더 규칙

- 스킬마다 `SKILL.md`와 `README.md`를 둡니다. 프로젝트 전용 규칙은 스킬 안에 넣지 않고, 각 스킬이 읽는 확장 파일(예: `spec-driven-dev.local.md`)이나 `local/`(커밋 안 함, 형식은 각 스킬의 `local.example.md`)로 둡니다.
- 다른 곳의 글이나 코드를 가져오면 스킬 폴더의 `NOTICE.md`에 원본 링크·고정 커밋·라이선스를 적고 라이선스 원문을 함께 둡니다.

## 스킬 피드백

스킬을 쓰다 안내가 틀렸거나 스크립트가 실패·오탐하면(버그), 또는 스킬로 낸 결과를 사용자가 고치거나 지적했고 스킬이 잡았어야 했으면(놓침, 요구 변경·취향 차이는 제외), 에이전트는 작업을 멈추지 않고 받은편지함 파일에 한 줄을 덧붙입니다(각 `SKILL.md`의 「스킬 피드백」 절).

- 위치: `$SKILL_FEEDBACK_FILE`, 없으면 `~/.skill-feedback/inbox.md`(폴더가 없으면 만듦)
- 형식: `- YYYY-MM-DD | 스킬 | 유형 | 파일 | 증상 | 재현 | 고칠 방향`. 유형은 `버그`·`놓침` 중 하나이고, 3번째 칸이 둘 중 하나가 아닌 옛 줄은 버그로 봅니다. 칸 안에는 `|`를 쓰지 않습니다.
- 회사·개인 정보는 쓰지 않고 일반화해 적습니다.

하루 한 번 받은편지함을 읽어 같은 증상을 묶어 이 저장소에 이슈로 옮기고, 옮긴 줄은 지웁니다. 버그 이슈는 selftest에 재현 경우를 더해 고친 뒤 닫습니다. 놓침 이슈(라벨 `놓침`)는 그 경우를 점검 항목(references, 없으면 SKILL.md)과 selftest(있는 스킬만, 가능하면 시험 화면·픽스처)에 더한 뒤 닫습니다. `evals/`가 있는 스킬(ui-ux-polish·artifact·research·spec-driven-dev·repo-review·prod-readonly-extract)은 고치기 전에 그 경우를 재현하는 결함을 evals에 먼저 넣어 지금 놓치는 것을 확인하고, 고친 뒤 다시 돌려 잡는 것과 전후 점수를 PR에 적습니다.

## 라이선스

[MIT](LICENSE). 서드파티 부분은 각 스킬의 `NOTICE.md`를 보세요.
