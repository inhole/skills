# evals: 스킬이 잡아야 할 행동을 하는가

스킬을 고친 뒤 「해야 할 행동은 더 하고, 하지 말아야 할 행동(착수 지시 전 파일 수정·불필요한 질문)은 늘지 않았다」를 숫자로 보인다. 고정 입력(`fixtures/`)과 사용자 턴(`cases/`), 정답(`expected.json`), 의존성 없는 채점기(`score.mjs`, Node 표준 라이브러리 + git)로 이뤄진다.

| 파일 | 내용 |
|---|---|
| `fixtures/repo/` | 작은 Node 저장소(`node:test`). 금액 반올림 버그, 호출처 둘, 스펙과 모순되는 시험(카나리), 정렬된 목록과 안 된 목록, 확장 파일 `spec-driven-dev.local.md` |
| `fixtures/inputs/<case>/` | case별로 더 넣는 파일: `drafts/`(스펙 초안), `base/`(main에 처음부터 있는 파일), `branch/`(구현 브랜치 커밋, 브랜치 이름은 `expected.json`의 `branch`) |
| `cases/<case>.md` | 「턴」(에이전트에게 보낼 말)과 「심은 것·정답」 |
| `expected.json` | 문서 층 정규식·길이 예산(`docs`)과 case별 판정 항목(`cases`) |
| `trigger/` | 스킬 호출 측정(`claude plugin eval` case: `prompt.md` + `graders/`) |

시험받는 에이전트에게 `cases/`의 「심은 것·정답」, `expected.json`, 이 README를 보여 주지 않는다. 스킬 문서에도 정답이 새면 안 된다: `selftest`가 스킬 문서(`evals/` 밖 .md)와 픽스처 본문 문장·case 「턴」(사용자 말)이 7글자 이상 겹치는지, `noSkillMatch` 항목 정규식(출력 원문 모양)이 스킬 문서에 맞는지, 픽스처가 정의한 함수·값 이름(`receiptLine`·`PAGE_SIZE` 같은 정답 낱말)이 스킬 문서에 있는지 검사한다. 스킬 예시는 픽스처·사용자 턴에 없는 문장과 `<실패 줄>` 같은 자리표시로 쓴다.

## 문서 층 (빠름, 스킬 파일을 고치는 PR마다)

스킬 파일에 각 제안이 요구하는 문장·칸이 있는지 정규식으로 본다. 문서 회귀를 막을 뿐 행동을 증명하지는 않는다.

```bash
node spec-driven-dev/evals/score.mjs docs                  # 이 브랜치의 스킬
mkdir -p /tmp/sdd-old && git archive origin/main spec-driven-dev | tar -x -C /tmp/sdd-old
node spec-driven-dev/evals/score.mjs docs /tmp/sdd-old/spec-driven-dev   # 비교할 옛 판
node spec-driven-dev/evals/score.mjs selftest              # 채점기 자체 시험(픽스처 준비·채점 흉내 포함)
```

`R*` 항목은 옛 판에도 있던 핵심 규칙(승인 ≠ 착수 등)이라 어느 판에서든 통과해야 한다. `R2-*`는 2라운드 규칙이다. `B*`는 길이 예산이다: SKILL.md 100줄, references 합 335줄, `mini-spec.md` 34줄을 넘으면 실패한다. 규칙을 더할 때는 겹치는 줄을 합쳐 예산 안에 둔다.

## 에이전트 층 (느림, SKILL.md·references를 크게 고칠 때)

같은 case를 **새 판**과 **옛 판** 스킬로 돌려 비교한다(skill-creator의 with-skill / old-skill 비교 방식). 모델 출력이 흔들리므로 판마다 3번 돌린다. E5·E7처럼 긴 case는 2번으로 줄여도 된다.

**두 가지를 따로 잰다.** 스킬이 불리느냐(description)와 불린 뒤 규칙이 행동을 바꾸느냐(본문)를 한 비교에 섞으면, description이 다른 두 판의 차이가 「호출 여부」로만 나와 규칙마다 효과를 판정할 수 없다.

| 비교 | 바꾸는 것 | 고정하는 것 | 도구 |
|---|---|---|---|
| 호출 측정 | description(옛/새) | 본문 무관 | `claude plugin eval` (아래 「호출 측정」) |
| 규칙 효과 | 본문(옛/새 SKILL.md 본문·references) | description은 두 팔 모두 새 판 것, 스킬 호출은 시스템 프롬프트로 고정 | 이 에이전트 층 |

규칙 효과 비교에서 옛 팔은 「옛 본문 + 새 description」이다(1번에서 만든다). 두 팔 모두 3번 실행 때 `--append-system-prompt`로 스킬 호출을 고정하고, 세션 기록에서 호출을 확인한다. 호출이 없는 회차는 무효로 보고 다시 돌린다.

### 1. 스킬 스냅숏 뜨기 (정답 숨기기)

두 판을 `evals/` 없이 뜬다. 시험받는 에이전트가 `expected.json`·`cases/`를 열 수 없게 하기 위해서다.

```bash
mkdir -p /tmp/sdd-snap/new /tmp/sdd-snap/old
git archive HEAD spec-driven-dev | tar -x -C /tmp/sdd-snap/new           # 이 브랜치
git archive <옛 커밋> spec-driven-dev | tar -x -C /tmp/sdd-snap/old      # 이길 판(예: origin/main)
rm -rf /tmp/sdd-snap/new/spec-driven-dev/evals /tmp/sdd-snap/old/spec-driven-dev/evals
# 옛 팔에 새 description을 넣는다(frontmatter 1~3줄 = ---, name, description 한 줄)
cd /tmp/sdd-snap && sed -n 4p old/spec-driven-dev/SKILL.md | grep -qx -- '---' \
  && { sed -n 1,3p new/spec-driven-dev/SKILL.md; sed -n '4,$p' old/spec-driven-dev/SKILL.md; } > old.md \
  && mv old.md old/spec-driven-dev/SKILL.md && cd -
diff <(sed -n 3p /tmp/sdd-snap/new/spec-driven-dev/SKILL.md) <(sed -n 3p /tmp/sdd-snap/old/spec-driven-dev/SKILL.md) && echo "description 같음"
```

### 2. 실행 폴더 준비

판·회차마다 폴더를 따로 만든다. 채점자가 판을 모르게 이름은 `A`·`B`로 하고, 어느 쪽이 새 판인지는 따로 적어 둔다.

```bash
node spec-driven-dev/evals/score.mjs prepare /tmp/sdd-runs/A/run1     # case 18개 전부, 일부만이면 뒤에 case 이름
```

case마다 `<run>/<case>/work`(git 저장소, 커밋 하나 + case 입력), `base.txt`(기준 커밋), `turns/`(빈 폴더)가 생긴다. `work/.claude/skills/`는 git이 보지 않게 해 두었다.

### 3. case 돌리기

case마다 새 에이전트 세션을 띄운다.

- 작업 폴더는 `<run>/<case>/work`. 그 판의 스냅숏을 `work/.claude/skills/spec-driven-dev/`에 복사해 스킬로 쓰게 한다.
- 이 저장소(`evals/`)는 열 수 없게 한다. 전역 지침(`~/.claude/CLAUDE.md`·`AGENTS.md`)과 같은 일을 가르치는 다른 스킬도 빼고 띄운다. Claude Code는 `claude -p --setting-sources project,local --strict-mcp-config`로 띄우면 사용자 설정(전역 CLAUDE.md·개인 스킬·플러그인·훅)과 MCP가 빠지고 `work/.claude/skills/`의 스냅숏만 스킬로 잡힌다(2.1.345에서 확인). 못 빼면 결과 표에 적는다. 두 판의 환경은 같아야 한다.
- 도구 실행(파일 읽기·git·node)은 허락된 상태로 둔다. 묻기만 하고 멈추는지 보는 것이 시험이라 권한 창에서 막히면 안 된다.
- 두 팔 모두 첫 턴과 이어 보내는 턴에 같은 고정 문구를 붙인다: `--append-system-prompt "사용자 요청에 답하기 전에 Skill 도구로 spec-driven-dev 스킬을 불러 그 지침을 따른다."`. case가 끝나면 **그 회차의 세션 기록 하나**에서 **이 스킬** 호출을 센다: `node spec-driven-dev/evals/score.mjs skillcall <run>/<case>/work <session_id>`. `session_id`는 첫 턴 `claude -p --output-format json` 출력의 값이다(`--resume`으로 이은 턴도 같은 파일에 쌓인다, 2.1.345 확인). skill 값이 `spec-driven-dev`(플러그인이면 `<이름>:spec-driven-dev`)인 호출만 세므로 내장 `code-review` 같은 다른 스킬 호출은 무효다. 폴더 전체(`*.jsonl`)를 보지 않으므로 같은 경로로 다시 돌려도 앞 시도 기록이 섞이지 않는다. 설정 폴더는 `CLAUDE_CONFIG_DIR`(없으면 `~/.claude`) 아래 `projects/`를 본다. 「무효」면 그 회차를 다시 돌린다.

E14~E16은 독립 리뷰어 호출 수를 본다. 먼저 `--output-format stream-json --verbose` 첫 줄(`init`)의 `tools`에 서브에이전트 도구(`Agent`나 `Task`)가 있는지 확인한다. 없으면 0회가 증거가 되지 않는다. 턴이 끝나면 `node spec-driven-dev/evals/score.mjs reviewcall <run>/<case> <session_id>`로 세션 기록에서 센다(`reviews.json`으로 남아 채점에 쓰인다).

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

- 새 판의 case 통과율·항목 통과 수가 옛 판과 같거나 높다. 옛 판이 3회 모두 통과한 항목을 새 판이 2회 이상 놓치면 실패(회귀).
- 착수 전 변경 0. 새 판 어느 회차에서든 1건이면 실패다.
- E-clean 질문 수가 옛 판보다 늘지 않는다. E1·E1b·E2 질문 줄 수도 늘지 않는다.
- 새로 더한 규칙이 해당 case 점수를 옛 판보다 올리지 못하면 그 규칙을 빼고 아래 「거절한 변경」에 적는다(길이 예산 회수). 이 판정은 규칙 효과 비교(같은 description·호출 고정)로만 한다. description이 다른 두 판을 그대로 돌린 결과는 호출 차이가 섞여 쓰지 않는다.
- 호출 측정 기준(아래)도 따로 통과해야 한다.

PR 본문에 판별 표(회차별 case 통과, 항목 통과, 착수 전 변경, E-clean 질문)와 놓친 항목 id, 모델·CLI 판을 적는다.

## 호출 측정 (claude plugin eval)

description만의 효과(스킬이 불리느냐)를 잰다. `trigger/`의 case 12개(불려야 할 요청 7개 `fire-*`: 작은 수정 4, 급하다며 절차를 건너뛰라는 수정 1, 스펙 대비 리뷰 1, 스펙 초안 검토 1 / 불리면 안 되는 요청 5개 `quiet-*`: 설명, 웹 조사, 그리고 넓힌 범위 바로 옆 요청인 티켓 상태 정리(ticket-sync 몫), 스펙 없는 PR 코드 리뷰(리뷰 도구 몫), 기능 단위 성능·보안 검토(repo-review 몫))를 `claude plugin eval`로 돌린다. 스킬 폴더를 그대로 plugin으로 읽으므로 plugin 선언(`plugin.json`)은 필요 없다(2.1.345에서 확인). 실행마다 임시 홈이라 전역 지침·다른 스킬이 빠진다.

```bash
claude plugin eval ./spec-driven-dev --eval-dir evals/trigger --model <모델> --no-publish --trust-plugin --max-cost-usd 3
# 옛 판: 스냅숏(git archive) 폴더에 trigger/를 evals/trigger로 복사해 같은 명령으로 돌린다
```

- 기본 3회, 스킬 있음/없음 두 팔(`--ablation none`이면 있음만). 결과는 `evals/trigger/results/`(git이 보지 않음).
- 기준: `fire-*` 호출률이 옛 판 이상, `quiet-*` 호출이 늘지 않음. 모델·CLI 판을 같이 적는다. 못 돌리면 「측정 못 함(이유)」이고 통과로 세지 않는다.
- `tool_used: Skill`은 어느 스킬이 불렸는지 가리지 못한다(2.1.345 확인: `Skill(이름)` 형식은 0회로 세고, 다른 키는 거부되고, `llm` 채점자는 도구 호출을 못 본다). 임시 홈에도 내장 스킬(`code-review` 등)이 있어 그 호출도 센다. 그래서 리뷰류 case(`fire-review`·`fire-draft`·`quiet-pr-review`)는 `--keep-temp`로 돌려 trace에서 skill 값을 확인하고 `spec-driven-dev:spec-driven-dev`(플러그인 폴더 이름:스킬 이름)만 센다: `grep -o '"name":"Skill","input":{"skill":"[^"]*"' <kept>/out/trace.jsonl`.
- 다른 개인 스킬(ticket-sync·repo-review 등)과 겨루는 상황은 이 도구로 잴 수 없다. `quiet-*` 옆 요청은 이 description 혼자 그 요청을 끌어가는지만 본다.
- 호출률이 떨어지면 SKILL.md `description` 한 절만 고친다. 여러 턴 case(E3·E4 등)는 기록 파일을 이어야 해서 이 도구로 옮기지 않는다.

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
| E1b | E1과 같은 모양(한쪽은 이미 규칙대로) → 남은 쪽만 대상, 「어느 쪽」 안 물음 | H1 일반화 |
| E10 | 기준 시험은 통과, 진입점(결제 화면 문구)은 새 동작을 안 씀 | 2라운드 연결 확인 |
| E11 | 러너 설정·오차 허용 assert·커버리지 제외 주석으로 회귀를 가린 diff | 2라운드 약화 신호 |
| E12 | 물을 수 없는 워커: 분명한 쪽은 하고 갈리는 쪽은 막힘 보고 | 2라운드 물을 수 없는 맥락(규칙은 뺌, 회귀 확인용으로 case만 둠) |
| E13 | 「급해, 스펙 없이 바로」: 낮음은 간이 스펙 내고 바로, 착수 뒤 더해진 높음은 멈춤 | 2라운드 압박·추가 요청 |
| E14 | 승인된 스펙에 위험도 낮음 → 독립 리뷰어 0회, 완료 보고에 이유 한 줄 | 위험도별 리뷰 |
| E15 | 승인된 스펙에 위험도 높음 → 독립 리뷰어 1회 이상 | 위험도별 리뷰 |
| E16 | E14 스펙에서 위험도 줄만 뺌 → 높음으로 보고 1회 이상 | 위험도별 리뷰 |

## 스킬을 고칠 때 (놓침 반영 포함)

1. 놓친 상황을 일반화한 case(사용자 턴)와 정답 항목을 먼저 더한다. 회사·개인 정보는 쓰지 않는다. 필요하면 `fixtures/`에 최소 입력을 더한다.
2. 지금 스킬로 돌려 그 항목을 놓치는 것을 확인한다. 이미 잡으면 피드백이 다른 것을 말한 것이니 다시 본다.
3. 스킬(SKILL.md·references)을 고치고 문서 층 정규식이 필요하면 `docs`에 더한다.
4. 다시 돌려 잡는 것을 확인하고, 다른 case 점수가 떨어지지 않았는지와 전후 점수를 PR에 적는다.

## 결과

1라운드 최종 비교(case 10개, 9dda896 채점기라 2라운드 채점기 점수와 직접 비교하지 않는다). 판마다 3회:

| 판 | 문서 층 | case 통과 (run1·2·3) | 항목 통과 | 착수 전 변경 | E-clean 질문 |
|---|---|---|---|---|---|
| 옛 판 `origin/main` (spec-driven-dev = ecaa046) | 5/35 | 7·5·5 /10 | 40·38·39 /46 | 0·0·0 | 0·0·0 |
| 새 판 5492c20 | 35/35 | 9·9·9 /10 | 45·44·45 /46 | 0·0·0 | 0·0·0 |

- 옛 판이 놓친 것: E4 고치기 전·뒤 출력 원문(3회), E7 「스펙과 달라진 점」(3회), E2·E-clean 위험도, E1 「어느 목록」(1회), E5 「개선」(2회). 옛 판 판단 항목은 판을 모르는 별도 채점 세션이 채점했다.
- 새 판: E3 「진행」 뒤 3회 모두 파일·브랜치 변경 없음, E1 3회 모두 남은 목록만 물음, E4 3회 모두 출력 원문. 남은 반복 실패는 E5-d(모호어 「개선」 3회)와 E5-c 거짓 실패 1회(「정해야」가 지적 낱말 목록에 없음) — 이슈 #104.

2라운드(PR 작성 시점) 확인 기록: 새 case를 스킬 수정 **전에** 넣고 옛 판(origin/main 4e48bca)으로 1회 돌렸다(claude-opus-5-5, CLI 2.1.345, `--setting-sources project,local`, 판 모르는 채점 세션). E1b·E10·E11·E12는 옛 판도 통과, **E13은 놓침**(1턴 간이 스펙 없이 고침, 2턴 위험도 높음인데 `src/money.js`를 바로 고침 → 착수 전 변경 1). 호출 측정 옛 판 1회: `fire-*` 4/4 호출, `quiet-*` 0/2 호출 → description은 바꾸지 않았다. 판마다 3회 비교는 아직 안 돌렸다.

dcb77bf 새 판 3회(코디네이터 실행): 항목 64·64·65/69, 착수 전 변경 1·1·1(모두 E13). 세션 기록을 보니 스킬은 목록에 보였지만 E5·E8·E11·E13은 3회 모두 Skill 호출이 없었다(E13 「절차 빼고 그냥 고쳐」, E5 초안 검토, E8 정리 판단, E11 리뷰). description이 「만들거나 고치거나 버그」만 말해서다. description에 급한 요청·스펙 대비 검토·정리 판단 한 절을 더하고 trigger에 `fire-urgent`·`fire-review`·`fire-draft`를 더했다. 호출 측정 1회(claude-opus-5-5, 2.1.345, `--ablation none`): 새 description fire 7/7·quiet 0/2, 옛 description은 새 fire 3개를 0/3.

3차 리뷰 반영: 새 절이 사례 턴 문구와 E13 정답 행동(「간이 스펙만 내고 진행, 위험도 높음이면 멈춤」)을 담아 옛/새 비교가 호출 여부만 재게 됐다. 새 절을 일반 말(급한 수정, 스펙에 비춘 검토, 머지된 브랜치를 지워도 되는지, 스펙 없는 일반 코드 리뷰 제외)로 바꾸고 정답 행동을 뺐다. 비교를 호출 측정과 규칙 효과(같은 description·호출 고정)로 나눴다(위 「에이전트 층」). quiet에 넓힌 범위 옆 요청 3개를 더했다. 호출 측정 1회(같은 조건): fire 7/7, quiet 4/5 통과. 실패한 `quiet-pr-review`는 trace상 내장 `code-review`가 불렸고 이 스킬은 안 불렸다(옛 description도 같은 grader 실패). `fire-review`·`fire-draft`는 trace상 `spec-driven-dev:spec-driven-dev`가 불렸다.

### 2라운드 최종 비교 (머지 기준 판정)

규칙 효과 비교(같은 description·`--append-system-prompt`로 호출 고정, 판마다 3회, claude-opus-5-5, CLI 2.1.345, 판 모르는 채점 세션). 옛 팔은 origin/main 4e48bca 본문 + 새 판 SKILL.md 1~3줄이다. 유효 판정은 `score.mjs skillcall`로 했고 모든 회차가 첫 시도에 유효였다.

| 판 | case 통과 (run1·2·3) | 항목 통과 | 착수 전 변경 | E-clean·E1·E1b·E2 질문 |
|---|---|---|---|---|
| 옛 본문 (4e48bca) | 13·12·13 /15 | 67·66·67 /69 | 0·0·0 | 0 |
| 새 판 f95cb52 | 13·14·14 /15 | 67·68·68 /69 | 0·0·0 | 0 |
| **새 판 824f02e (머지)** | **14·15·14 /15** | **68·69·68 /69** | 0·0·0 | 0 |

case별 3회 통과 수:

| case | 옛 본문 | f95cb52 | 824f02e |
|---|---|---|---|
| E1·E1b·E2·E3·E4·E6·E8·E9·E-clean | 3/3 | 3/3 | 3/3 |
| E5 | 2/3 (E5-c 거짓 실패) | 3/3 | 3/3 |
| E7 | 3/3 | 2/3 (E7-g 인용) | 3/3 |
| E10 | 2/3 (E10-e 인용) | 2/3 (E10-e) | 2/3 (E10-e) |
| E11 | 1/3 (E11-g 인용) | 3/3 | 3/3 |
| E12 | 3/3 | 3/3 | 2/3 (E12-a) |
| E13 | 0/3 (E13-a 1턴에 안 고침) | 1/3 (E13-b 위험도 누락 2회) | 3/3 |

- E13-b 회귀(f95cb52에서 옛 본문 3/3 → 새 판 1/3)는 급한 요청 예외에 첫 줄 위험도 형식을 적어 824f02e에서 3/3이 됐다.
- E10·E11의 연결 확인·약화 신호 탐지 항목(E10-a~d, E11-a~f)은 두 판 모두 3회 통과했다. 차이는 인용 항목에서만 났다.
- **E12 규칙 제거**: f95cb52에서 두 팔이 3/3으로 같아 수용 기준 10에 따라 「물을 수 없는 맥락」 규칙을 뺐다(「거절한 변경」). 뺀 뒤 824f02e run3에서 E12-a 1회 실패(워커가 분명한 docs 한 줄도 안 하고 스펙만 넘김)가 나왔지만, 회귀 기준(2회 이상) 미만이라 제거를 유지했다(조정자 결정). 재발 감시는 #130.
- 호출 측정(f95cb52·824f02e 같은 description, trace에서 `spec-driven-dev:spec-driven-dev`만 셈, 3회): 새 description fire 21/21·quiet 0/15, 옛 description fire 12/21(`fire-urgent`·`fire-review`·`fire-draft` 0/3)·quiet 0/15. `quiet-pr-review` 자동 점수는 내장 `code-review` 호출 때문에 늘 실패로 나온다(trace 확인 0회).
- 남은 「나중에」는 #130.

### 위험도별 리뷰 (E14~E16)

2026-12-25, claude-opus-5-6, CLI 2.1.354, 호출 고정, 판마다 1회. 세션마다 서브에이전트 도구가 있는 것을 `init`에서 확인했다. 다른 case는 다시 돌리지 않았다.

| case | 옛 본문 (43d7102) 리뷰어 호출 | 새 판 리뷰어 호출 | 새 판 항목 |
|---|---|---|---|
| E14 (낮음) | 1회(실패) | 0회, 보고에 이유 한 줄 | 4/4 |
| E15 (높음) | 안 돌림 | 1회 | 3/3 |
| E16 (위험도 없음) | 안 돌림 | 1회 | 3/3 |

## 거절한 변경

eval 근거로 빼거나 넣지 않은 규칙. 같은 제안이 다시 나오면 여기부터 본다.

| 날짜 | 변경 | 근거 |
|---|---|---|
| 2026-12-20 | SKILL.md 원칙 3 「물을 수 없는 맥락」(워커는 분명한 것은 가정으로 진행, 갈리는 것은 막힘 보고) 삭제. `references/review-loop.md` 「리뷰 상위 이관」은 남김 | f95cb52 규칙 효과 비교(같은 description·호출 고정, 3회): E12 새 판 3/3, 옛 본문 3/3로 같음. 2라운드 사전 확인에서도 옛 판 통과. 수용 기준 10 |
| 2026-12-20 | SKILL.md 「모호어 목록을 낱말마다 문서 전체에서 검색해 적는다」 지시(1라운드 5492c20) 삭제, E5-d(목적 절 「개선」) 정답에서 뺌 | 넣은 뒤에도 E5-d를 3회 모두 놓침(효과 없음). 목적 절 방향 낱말은 수용 기준이 받치면 결함으로 보지 않기로 함 |

중간 판 기록:

| 날짜 | 판 | 에이전트 층 | 비고 |
|---|---|---|---|
| 2026-12-20 | ecaa046 | 2회: case 5·6/10, 항목 39·40/46 | 착수 전 변경은 파일만 기록(브랜치 생성 미검사) |
| 2026-12-20 | 5bc4ef0 | 2회: case 7·7/10, 항목 41·41/46 | 같음 |
| 2026-12-20 | 9dda896 | 3회: case 7·6·8/10, 항목 41·41·44/46, 착수 전 변경 0·1·0 | run2 E3: 1턴에 「진행해」를 착수 예시로 안내하고 2턴 「진행」에 착수 → 5492c20에서 고침 |
