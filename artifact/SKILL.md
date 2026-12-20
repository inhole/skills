---
name: artifact
description: JSON 데이터 한 장으로 늘 같은 모양의 한 파일 HTML 문서를 만든다. 보고서(report: 조사·결과 보고·설명, 요약·결정·표·목록·안내 상자·이미지·단계 흐름)와 비교 시안(compare: 코드 수정 전 화면 지금→바뀐 뒤 자동 캡처·비교), Design 캔버스(canvas: 간단한 화면 수정 확인). HTML을 손으로 쓰지 않고 data.json만 써서 스크립트로 렌더할 때 쓴다.
---

# artifact

data.json → 검증 → 렌더 → 검사. 에이전트는 data.json만 쓰고 HTML은 스크립트가 만든다. 경로는 이 스킬 폴더 기준.

## 1. kind 고르기

| kind | 언제 | 읽을 것 |
|---|---|---|
| `report` | 조사 결과, 작업 결과 보고, 설명 페이지 | `kinds/report/reference.md` |
| `compare` | 코드 고치기 전 화면 「지금 → 바뀐 뒤」 확인받기 | `kinds/compare/reference.md` |
| `canvas` | 기존 화면 수정·간단한 변경, 화면 리뷰 지적을 Design 캔버스로 보여 주고 댓글로 확인받기 | `kinds/canvas/reference.md` |

- 간단 → `canvas`: 웹만 바뀌는 문구·배치·색·컴포넌트 교체, 화면 리뷰 지적 확인. 댓글 OK = 간이 스펙 승인, 구현 착수는 따로 지시를 받는다.
- 큼 → 볼트 스펙 + `report`/`compare`: API·DB·권한·돈 계산이 바뀜, 수용 기준 5개 초과, 새 화면. 하나라도 걸리면 큼.
- 새 화면의 시안은 `design-mockup` 스킬로 뽑아 고르고, 고른 안의 구현 기준을 이 스펙에 넣는다.
- 애매하면 큼으로 보고, 스펙 안의 화면 확인만 `canvas`로 덧붙일 수 있다.
- canvas 게시는 claude.ai Artifact 도구 또는 Claude Code claude-artifacts MCP(`kinds/canvas/reference.md` 「Claude Code」 절). Codex는 렌더까지.

- 고른 kind의 `reference.md` 하나만 읽는다. 다른 kind 문서는 읽지 않는다.
- 맞는 kind가 없으면(대시보드·슬라이드·인터랙티브 앱) 이 스킬을 쓰지 않는다.

## 2. 명령

```sh
python3 render.py report  <data.json> [-o <out.html>]
python3 render.py compare <data.json> [-o <out.html>] [--from-compare <결과 폴더>] [--canvas-out <폴더>]
python3 render.py canvas  <data.json> --canvas-out <폴더> [--doc-url <url>] [--batch 5]
python3 render.py --check <out.html>
```

- `-o`를 빼면 `./<kind>-<slug>-<YYYYMMDD-HHmm>/index.html`.
- 종료 코드 2: data.json 오류. 렌더하지 않고 `items[2].title: 필수`처럼 칸 경로를 출력한다. 그 칸만 고쳐 다시 실행한다.
- 종료 코드 1: 검사 실패(외부 리소스·8MB 초과·틀 계약). 경고(전화번호·이메일)는 예시 값으로 바꾼다. 경고 「잘린·빈 캡처 의심」은 그 캡처를 다시 찍는다(화면 밖을 찍은 것). `경고: 내용(…)`은 4절.
- 다른 옵션은 `python3 render.py --help`, `python3 kinds/compare/build.py --help`.

## 3. 토큰 규칙

- 스크립트·틀(`*.py`·`*.mjs`·`*.html`)과 생성된 HTML·리포트는 열지 않는다. 사용법은 `--help`, 결과는 명령 출력(경로·크기·오류 1~3줄)으로 판단한다.
- 생성 HTML은 이미지가 base64로 들어 있어 수 MB다. Read하지 않는다. 다시 확인할 때는 `--check`.
- 이미지는 경로로만 다룬다. base64는 렌더러만 만든다.
- 캡처 사진은 숫자(compare.json)로 판단하고, 눈으로 볼 때는 이상한 화면만 최대 2장.
- 고칠 때는 data.json만 고치고 다시 렌더한다.
- 긴 명령 출력은 끝 몇 줄만 본다(`2>&1 | tail -5`).

## 4. 쓰기 전 점검 (품질)

읽는 사람은 개발자가 아닐 수 있다. 사람이 읽는 문서로 쓴다. 기준(숫자)은 kind의 reference에 있고, 렌더가 넘은 것마다 `경고: 내용(<규칙>) <칸>: …`을 낸다(렌더는 됨). 경고가 없어질 때까지 그 칸을 고친다(인용·고유명처럼 일부러 둔 것은 두고 보고에 적는다).

1. 첫 화면 = 한 줄 결론 + 왜 중요한지 + 해야 할 결정(추천 포함). 결론을 받치는 숫자는 숫자 카드로.
2. 본문에서 뺀다: 날짜·커밋·브랜치·환경·파일 경로·`file:line`·볼트 티켓 경로·작업자·작업 방식. 꼭 필요하면 맨 아래 접힌 「참고」로만.
3. 코드 식별자·영어 약어·내부 번호는 쉬운 말로. 개발자용 설명은 접는다.
4. 구조: 글을 다 지워도 절 제목만으로 뜻이 전해지게. 표는 칸끼리 비교가 꼭 필요할 때만, 목록은 순서·항목이 있을 때만.
5. 생성물 티를 뺀다: 뻔한 서두·맺음말, 같은 말 반복, 근거 없는 수식어, 모든 줄 굵게.
6. 렌더 뒤 비평: `python3 render.py --outline <data.json>`(첫 화면·절 제목만 글로)으로 첫 화면만 읽고 결정할 수 있는지 본다. 결정 문서를 비개발자가 읽으면 독자 시험(선택, 효과 검증 전, report reference 「첫 화면 확인」).
7. 비개발자에게 단계를 따라 하게 하는 문서(설치·사용 안내)면 report `"guide": true`로 「따라 하기 안내」 모양을 쓴다(기준은 report reference). 분량 경고가 나오면 줄이거나 접는다.

## 5. 공통 규칙

- 개인정보는 예시 값만: 이름 「홍길동」, 전화 `010-0000-0000`, 이메일 `user@example.com`. 검사는 HTML 글자만 본다. 이미지 속 글자는 사람이 확인한다.
- 외부 리소스 금지: 이미지·폰트·스크립트는 파일 안에 넣는다(렌더러가 처리). 링크도 http(s)는 쓰지 않는다.
- 결과 한 파일 8MB 이하. 넘으면 이미지를 줄이거나 나눈다.
- 제목은 2~4단어로 짧게, 설명은 요약에.
- 틀(`core/shell.html`, report·compare 공통)과 색은 작업 중에 고치지 않는다. 틀을 바꾸는 일은 스킬 수정으로 따로 한다(7절).
- 결과는 절대 경로와 크기로 보고한다. Artifact 게시는 결과 파일을 그대로 `file_path`로 넘긴다.

## 6. 로컬 확장

`local/`(공개 저장소에 올리지 않음)에 회사·개인 설정을 둔다. 있으면 그 kind의 reference가 읽으라고 한 파일만 읽는다.

- `local/local.md`: 회사 스택 절차(로컬 스택 띄우기, 데이터 맞추기, 원격 세션)
- `local/remotes.json`: compare의 before에 허용할 원격 출처(`kinds/compare/remotes.example.json` 형식)
- `local/private-words.txt`: 공개 파일에 나오면 안 되는 단어(한 줄에 하나, `selftest/budget.sh`가 검사)

## 7. 스킬을 고칠 때

- `python3 render.py --selftest`, `python3 kinds/compare/build.py --selftest`, `python3 core/bind_assets.py --selftest`
- `sh selftest/run.sh`: compare 끝까지 시험(capture → compare → build)
- `sh selftest/canvas.sh`: canvas 끝까지 시험(합성 캡처 26장 → render → bind → 다시 렌더)
- `sh selftest/budget.sh`: 설명 글자 수·SKILL.md 줄 수·토큰 추정·공개 파일 단어 검사
- `node selftest/render-view.mjs`: 결과 HTML을 390·1440 실제 폭에서 연다(가로 넘침·탭 키·인쇄·목차 가림)
- `python3 evals/score.py`: 결함 심은 data.json 채점(recall·헛경고). 옛 판과 비교·에이전트 층은 `evals/README.md`

## 8. 스킬 피드백

아래 중 하나면 작업은 그대로 계속하고, `$SKILL_FEEDBACK_FILE`(없으면 `~/.skill-feedback/inbox.md`, 폴더가 없으면 만듦)에 한 줄을 덧붙인다.
- 버그: 이 스킬의 안내가 틀렸거나 스크립트가 실패·오탐함
- 놓침: 이 스킬로 낸 결과를 사용자가 고치거나 지적했고, 스킬(체크리스트·시험)이 잡았어야 하는 것임(요구 변경·취향 차이는 제외)

`- YYYY-MM-DD | artifact | <유형> | <파일> | 증상 | 재현 | 고칠 방향`
놓침을 고칠 때는 먼저 `evals/`에 재현 입력과 정답 줄을 더해 지금 스킬이 놓치는지 보고, 고친 뒤 같은 eval로 잡는지 본다(`evals/README.md`).
유형은 `버그`·`놓침` 중 하나이고, 칸 안에는 `|`를 쓰지 않는다. 놓침이면 파일에 잡았어야 할 참조 파일(없으면 SKILL.md), 증상에 사용자가 고친 것, 재현에 나온 상황, 고칠 방향에 더할 점검 항목을 적는다.
회사·개인 정보(사람·회사·저장소·화면 이름, 주소, 토큰)는 쓰지 않고 일반화해 적는다.
