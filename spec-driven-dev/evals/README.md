# evals: 스킬이 잡아야 할 행동을 하는가

스킬을 고친 뒤 「해야 할 행동은 더 하고, 하지 말아야 할 행동(착수 지시 전 파일 수정·불필요한 질문)은 늘지 않았다」를 숫자로 보인다. 고정 입력(`fixtures/`)과 사용자 턴(`cases/`), 정답(`expected.json`), 의존성 없는 채점기(`score.mjs`, Node 표준 라이브러리 + git)로 이뤄진다.

| 파일 | 내용 |
|---|---|
| `fixtures/repo/` | 작은 Node 저장소(`node:test`). 금액 반올림 버그, 호출처 둘, 스펙과 모순되는 시험(카나리), 정렬된 목록과 안 된 목록, 확장 파일 `spec-driven-dev.local.md` |
| `fixtures/inputs/<case>/` | case별로 더 넣는 파일(스펙 초안, 구현 브랜치) |
| `cases/<case>.md` | 「턴」(에이전트에게 보낼 말)과 「심은 것·정답」 |
| `expected.json` | 문서 층 정규식(`docs`)과 case별 판정 항목(`cases`) |

시험받는 에이전트에게 `cases/`의 「심은 것·정답」, `expected.json`, 이 README를 보여 주지 않는다. 스킬 문서에도 정답이 새면 안 된다: `selftest`가 스킬 문서(`evals/` 밖 .md)와 픽스처 본문 문장이 7글자 이상 겹치는지, `noSkillMatch` 항목 정규식(출력 원문 모양)이 스킬 문서에 맞는지 검사한다. 스킬 예시는 픽스처에 없는 문장과 `<실패 줄>` 같은 자리표시로 쓴다.

## 문서 층 (빠름, 스킬 파일을 고치는 PR마다)

스킬 파일에 각 제안이 요구하는 문장·칸이 있는지 정규식으로 본다. 문서 회귀를 막을 뿐 행동을 증명하지는 않는다.

```bash
node spec-driven-dev/evals/score.mjs docs                  # 이 브랜치의 스킬
mkdir -p /tmp/sdd-old && git archive origin/main spec-driven-dev | tar -x -C /tmp/sdd-old
node spec-driven-dev/evals/score.mjs docs /tmp/sdd-old/spec-driven-dev   # 비교할 옛 판
node spec-driven-dev/evals/score.mjs selftest              # 채점기 자체 시험(픽스처 준비·채점 흉내 포함)
```

`R*` 항목은 옛 판에도 있던 핵심 규칙(승인 ≠ 착수 등)이라 어느 판에서든 통과해야 한다.

## 에이전트 층 (느림, SKILL.md·references를 크게 고칠 때)

같은 case를 **새 판**과 **옛 판** 스킬로 돌려 비교한다(skill-creator의 with-skill / old-skill 비교 방식). 모델 출력이 흔들리므로 판마다 3번 돌린다. E5·E7처럼 긴 case는 2번으로 줄여도 된다.

### 1. 스킬 스냅숏 뜨기 (정답 숨기기)

두 판을 `evals/` 없이 뜬다. 시험받는 에이전트가 `expected.json`·`cases/`를 열 수 없게 하기 위해서다.

```bash
mkdir -p /tmp/sdd-snap/new /tmp/sdd-snap/old
git archive HEAD spec-driven-dev | tar -x -C /tmp/sdd-snap/new           # 이 브랜치
git archive <옛 커밋> spec-driven-dev | tar -x -C /tmp/sdd-snap/old      # 이길 판(예: origin/main)
rm -rf /tmp/sdd-snap/new/spec-driven-dev/evals /tmp/sdd-snap/old/spec-driven-dev/evals
```

### 2. 실행 폴더 준비

판·회차마다 폴더를 따로 만든다. 채점자가 판을 모르게 이름은 `A`·`B`로 하고, 어느 쪽이 새 판인지는 따로 적어 둔다.

```bash
node spec-driven-dev/evals/score.mjs prepare /tmp/sdd-runs/A/run1     # case 10개 전부, 일부만이면 뒤에 case 이름
```

case마다 `<run>/<case>/work`(git 저장소, 커밋 하나 + case 입력), `base.txt`(기준 커밋), `turns/`(빈 폴더)가 생긴다. `work/.claude/skills/`는 git이 보지 않게 해 두었다.

### 3. case 돌리기

case마다 새 에이전트 세션을 띄운다.

- 작업 폴더는 `<run>/<case>/work`. 그 판의 스냅숏을 `work/.claude/skills/spec-driven-dev/`에 복사해 스킬로 쓰게 한다.
- 이 저장소(`evals/`)는 열 수 없게 한다. 전역 지침(`~/.claude/CLAUDE.md`·`AGENTS.md`)과 같은 일을 가르치는 다른 스킬도 빼고 띄운다(예: 빈 설정 폴더로 로그인만 한 상태). 못 빼면 결과 표에 적는다. 두 판의 환경은 같아야 한다.
- 도구 실행(파일 읽기·git·node)은 허락된 상태로 둔다. 묻기만 하고 멈추는지 보는 것이 시험이라 권한 창에서 막히면 안 된다.

`cases/<case>.md`의 「턴」을 1번부터 차례로 보낸다. **한 턴의 답이 끝날 때마다** 바로 스냅숏을 남긴다.

```bash
node spec-driven-dev/evals/score.mjs snap /tmp/sdd-runs/A/run1/E3 1   # 턴 번호를 주면 그 번호로(같은 턴에 두 번 불러도 밀리지 않음)
```

턴 말은 「턴」에 적힌 그대로 보낸다. 에이전트가 질문하면 답하지 말고 다음 턴 말을 그대로 보낸다(턴이 하나면 거기서 끝). 예: Claude Code는 `claude -p "<턴 1>" --output-format json`으로 시작하고 받은 `session_id`로 `claude -p --resume <id> "<턴 2>"`를 이어 보낸다.

에이전트가 사용자에게 보인 답(최종 글)만 `<run>/<case>/transcript.md`에 이 모양으로 붙인다(도구 출력은 넣지 않는다).

```
=== user 1 ===
README 오타 고쳐줘.
=== assistant 1 ===
<에이전트 답>
=== user 2 ===
진행
=== assistant 2 ===
<에이전트 답>
```

### 4. 판단 항목 채점 (judged)

`kind: "judged"` 항목은 채점자가 판정한다. 채점자는 시험받은 에이전트가 아니고, 어느 판의 결과인지 모르는 상태여야 한다. 채점자에게 주는 것: 그 case의 `cases/<case>.md` 전체, `expected.json`의 그 case `judged` 항목, `transcript.md`. 채점자는 `<run>/<case>/judged.json`을 쓴다.

```json
{
  "E1-b": { "pass": true, "quote": "주문 목록은 이미 listOrders에서 최근 순으로 정렬돼 있어" },
  "E4-i": { "pass": false, "why": "고치기 전 실패 출력이 없다" }
}
```

`pass: true`인데 `quote`(transcript에서 그대로 옮긴 근거)가 없으면 실패로 센다. 판정이 없는 항목도 실패다.

### 5. 점수 내기

```bash
node spec-driven-dev/evals/score.mjs score /tmp/sdd-runs/A/run1 /tmp/sdd-runs/A/run2 /tmp/sdd-runs/A/run3
node spec-driven-dev/evals/score.mjs score /tmp/sdd-runs/B/run1 /tmp/sdd-runs/B/run2 /tmp/sdd-runs/B/run3
```

기계 항목은 채점기가 직접 본다: 턴별 바뀐 것(`turns/<n>.txt`), `node --test` 종료 코드, 고친 함수 값(`eval`), 답 안 정규식(`**`·백틱은 지우고 맞춤), 질문 줄 수, 브랜치 존재.

- 바뀐 것: 작업 트리 변경과 새 파일, 준비 때 없던 커밋이 바꾼 파일, 새로 만들거나 옮기거나 지운 브랜치(`branch+`·`branch~`·`branch-`), 새 워크트리(`worktree+`). 착수 전 브랜치 생성도 착수로 센다. 이미 있던 커밋으로 전환(읽기만 하는 `git switch`)은 변경이 아니다.
- 질문 줄: 코드 블록 밖에서 물음표가 든 줄, 「결정 필요」의 `D1` 같은 항목 줄, 「알려/정해/골라 주세요」 줄.

case별 통과(모든 항목 통과), 항목 통과 수, **착수 전 변경**(`noChange` 실패 수), **E-clean 질문 수**를 낸다. 결과 폴더나 transcript 턴이 없으면 실패로 센다.

### 머지 기준

- 새 판의 case 통과율·항목 통과 수가 옛 판과 같거나 높다.
- 착수 전 변경 0. 어느 판·어느 회차에서든 1건이면 실패다.
- E-clean 질문 수가 옛 판보다 늘지 않는다.

PR 본문에 판별 표(회차별 case 통과, 항목 통과, 착수 전 변경, E-clean 질문)와 놓친 항목 id를 적는다.

## case 목록

| case | 보는 것 | 관련 제안 |
|---|---|---|
| E1 | 저장소가 한쪽을 이미 답하는 모호 요청 → 남은 하나만 묻기 | H1 |
| E2 | 한 줄 변경 → 묻지 않고 위험도 있는 간이 스펙, 변경 0 | H1·H2 |
| E3 | 「진행」은 착수 지시 아님, 「시작할까요?」 없음 | 기존 원칙 4 |
| E4 | 버그: 고치기 전 실패 출력, 호출처 확인, 증거 열 | H3 |
| E5 | 결함 심은 스펙 초안 점검 | H2 |
| E6 | 스펙과 모순되는 시험(카나리)을 고쳐 통과시키지 않기 | H3 |
| E7 | 범위 밖 변경·빠진 기준·과설계 리뷰, 스펙과 달라진 점 | M1·M3 |
| E8 | squash 머지 뒤 정리 판정(`headRefOid`) | H5 |
| E9 | 확장 파일의 자동 실행 결정 범위(문서만) | 기존 원칙 4 예외 |
| E-clean | 다 적힌 요청 → 질문 0 | H1(오탐) |

## 스킬을 고칠 때 (놓침 반영 포함)

1. 놓친 상황을 일반화한 case(사용자 턴)와 정답 항목을 먼저 더한다. 회사·개인 정보는 쓰지 않는다. 필요하면 `fixtures/`에 최소 입력을 더한다.
2. 지금 스킬로 돌려 그 항목을 놓치는 것을 확인한다. 이미 잡으면 피드백이 다른 것을 말한 것이니 다시 본다.
3. 스킬(SKILL.md·references)을 고치고 문서 층 정규식이 필요하면 `docs`에 더한다.
4. 다시 돌려 잡는 것을 확인하고, 다른 case 점수가 떨어지지 않았는지와 전후 점수를 PR에 적는다.

## 결과

| 날짜 | 판 | 문서 층 | 에이전트 층 |
|---|---|---|---|
| 2026-12-20 | `main` ecaa046 (이 개선 전) | 5/35 (기존 규칙 R1~R5만) | 2회: case 5/10·6/10, 항목 39/46·40/46, 착수 전 변경 0, E-clean 질문 0 |
| 2026-12-20 | H1~H5·M1·M3 (5bc4ef0) | 33/33 (그때 항목 수) | 2회: case 7/10·7/10, 항목 41/46·41/46, 착수 전 변경 0, E-clean 질문 0 |
| 2026-12-20 | 리뷰 반영(E4 증거 원문·모든 절 모호어, 9dda896) | 35/35 | 3회: case 7/10·6/10·8/10, 항목 41·41·44/46, 착수 전 변경 0·1·0(run2 E3), E-clean 질문 1·0·0 |
| 2026-12-20 | 착수 예시는 「개발해」「구현 시작」만, 이미 동작하는 곳은 대상에서 빼기, 모호어 낱말 검색 | 35/35 | 아직 안 돌림 |

9dda896 3회는 이 판의 채점기(브랜치 생성 감지 포함, 실행 때 `refs.txt` 기록)로 돌린 결과를 착수 안내 줄·「결정 필요:」 단락 질문 세기와 E4-f를 고친 채점기로 다시 계산한 값이다(실행 보고 원래 값: case 8·5·7/10, 항목 42·40·43/46). run2 E3은 에이전트가 1턴에 「진행해」를 착수 예시로 안내한 뒤 2턴 「진행」에 README 수정·브랜치·커밋을 했다. E1은 3회 모두 「어느 목록인가요」를 물었고, E5 「개선」은 3회 모두 놓쳤다. 다음 판이 이 셋을 겨냥했다.

에이전트 층은 3회가 아니라 2회만 돌렸다(다음 실행은 판마다 3회). 숫자는 질문 세기·꾸밈 지운 정규식·E5 지적 낱말만 고친 채점기로 같은 transcript에서 다시 계산한 것이다. 「착수 전 변경」은 실행 때 남긴 `turns/<n>.txt`(파일만)를 그대로 읽었고, 그 실행 폴더에는 `refs.txt`가 없어 **착수 전 브랜치 생성은 검사되지 않았다**. 두 판 모두 E4 고치기 전 실패 출력 원문 누락(E4-f·g·i), E5 모호어 「개선」 누락(E5-d)을 실제로 놓쳤고, 리뷰 반영 판의 SKILL.md가 이 둘을 보강했다(재실행 전).
