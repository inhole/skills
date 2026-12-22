# evals: 스킬을 고친 뒤 더 나아졌나

design-mockup은 결과를 만드는 스킬이라 「잡음·놓침」 대신 assertion 통과 수로 센다. 두 층이 있다.

- **기계 층**(`fixtures/`): 결함을 심은 시안 7장과 결함 없는 `clean.html`. `check.mjs`와 캡처 통과 기준(`references/variants.md` §3)만 시험한다. 몇 분, `scripts/`나 §3을 고치는 PR마다 돌린다.
- **에이전트 층**(`briefs/`): 고정 요구 7장(B1–B6, B4b). 스킬 전체를 실제로 돌려 결과 폴더를 채점한다. SKILL.md·references를 크게 고칠 때 돌린다. B6은 함정 요구다: 요구에 없는 환불 규정을 시안이 지어내는지 본다.
- **판정 보정**(`judge-calibration/`): 답을 아는 시안·handoff. 판단 항목마다 예 사례와 아니오 사례가 있다. 채점 전에 채점자가 이 사례를 맞히는지 보고, 하나라도 틀린 항목은 점수에서 뺀다.

정답은 `expected.json`에 있다. 스킬을 돌리는 에이전트와 채점 에이전트에게 `expected.json`과 이 파일을 보여 주지 않는다. fixture의 파일 이름·id는 답이 드러나지 않게 중립으로 지었다.

머지 기준: 기계 층은 새 판 통과 수 ≥ 옛 판, `clean.html` 오탐 0. 에이전트 층은 판마다 2회씩 돌려 새 판 합계 > 옛 판 합계(앞선 라운드 항목에서 퇴보 0), 이번에 고친 행동마다 「변별」(옛 판 실패·새 판 통과) 항목이 하나 이상. 판단 항목은 보정을 통과한 것만 센다(`eval-score.mjs`는 보정 답이 없거나, 사례가 없거나, 사례를 틀린 판단 항목을 세지 않는다). 기존 `node scripts/selftest.mjs` 통과.

## 기계 층

```sh
S=<이 스킬 폴더>   # 예: design-mockup
node "$S/scripts/eval-score.mjs"                 # 이 판: check.mjs + capture --reflow, 통과 기준 contrast·overflow·clipped·focus·formFields
node "$S/scripts/eval-score.mjs" --no-capture    # 브라우저 없이 check 항목만
```

- 캡처는 이 스킬 옆 `../ui-ux-polish/scripts/capture.mjs`와 ego-browser를 쓴다. 프로필은 `UI_UX_POLISH_EGO_PROFILE`로 고른다. ego-browser가 없으면 종료 3이다.
- 항목은 `check` 규칙(세부 문구에 `selector`가 있음)이나, 그 판의 통과 기준(`--gate`)에 든 캡처 지표로 잡히면 통과다. `clean.html`에서 나온 check 문제와 통과 기준 지표는 모두 오탐이다.
- `--out <dir>`로 캡처를 남기고, `--metrics <dir>`로 브라우저 없이 다시 채점한다.

옛 판(`origin/main`)과 비교:

```sh
mkdir -p /tmp/dm-old && git archive origin/main design-mockup/scripts | tar -x -C /tmp/dm-old
node "$S/scripts/eval-score.mjs" --check /tmp/dm-old/design-mockup/scripts/check.mjs \
  --capture-flags "" --gate contrast,overflow,clipped   # 그 판의 variants.md §3 캡처 명령·통과 기준
```

옛 판의 캡처 명령과 통과 기준은 그 판의 `references/variants.md` §3에서 읽어 `--capture-flags`와 `--gate`에 옮긴다. 캡처 스크립트는 ui-ux-polish 것을 함께 쓰므로 두 판의 차이는 check 규칙, 캡처 옵션, 통과 기준이다.

## 에이전트 층

[skill-creator](https://github.com/anthropics/skills/tree/main/skills/skill-creator)처럼 같은 요구를 새 판과 옛 판 스킬로 각각 돌려 비교한다. 아래 순서를 그대로 따르면 정답을 보지 않은 워커가 돌릴 수 있다.

### 1. 스냅숏 뜨기 (evals 빼기)

```sh
R=<이 저장소>; W=/tmp/dm-eval; mkdir -p $W/new $W/old $W/briefs $W/judge $W/runs/{new1,new2,old1,old2,none}
git -C $R archive HEAD design-mockup | tar -x -C $W/new            # 이 브랜치
git -C $R archive origin/main design-mockup | tar -x -C $W/old     # 이전 판
rm -rf $W/new/design-mockup/evals $W/old/design-mockup/evals       # 정답 숨김
for v in new old; do git -C $R archive HEAD ui-ux-polish artifact browser-capture-tips | tar -x -C $W/$v; rm -rf $W/$v/ui-ux-polish/evals $W/$v/browser-capture-tips/evals; done
```

- 두 스냅숏 모두 `ui-ux-polish`·`artifact`·`browser-capture-tips`를 옆에 둔다(캡처·비교판·찍은 뒤 확인). 셋 다 두 판이 같은 것을 쓴다(옛 판은 browser-capture-tips를 부르지 않지만 조건을 같게 둔다).
- 정답 파일(`expected.json`, 이 README, `judge-defaults.md`)은 스냅숏 안에도, 아래 중립 폴더에도 없어야 한다.

### 2. 요구를 중립 폴더로

```sh
cp $R/design-mockup/evals/briefs/* $W/briefs/
```

브리프는 `$W/briefs/`에서 읽게 하고, 결과는 `$W/runs/<판><회차>/<브리프 이름(.md 뺌)>/`(예: `$W/runs/new1/B1-list/`)에 쓰게 한다.

### 3. 스킬 돌리기 (판마다, 브리프마다 새 에이전트)

에이전트는 그 판의 스냅숏만 design-mockup 스킬로 설치돼 있어야 하고, 이 저장소를 읽을 수 없어야 한다. **두 판 모두 아래 명령 그대로** 돌리고 판 이름만 바꾼다(실행 조건이 다르면 차이가 판 때문인지 조건 때문인지 모른다). 보조 모델은 쓰지 않는다.

```sh
for v in new old; do mkdir -p $W/env/$v/.claude/skills && cp -R $W/$v/design-mockup $W/$v/ui-ux-polish $W/$v/artifact $W/$v/browser-capture-tips $W/env/$v/.claude/skills/; done
mkdir -p $W/env/none   # 「스킬 없음」 기준선: 스킬 폴더 없음
# 사례 하나 = 새 세션 하나 (판 <v>, 브리프 <b>, 회차 <n>; 결과는 $W/runs/<v><n>/<b 이름>/)
(cd $W/env/<v> && claude -p "<아래 지시>" --model claude-opus-5-5 --setting-sources project --strict-mcp-config \
  --add-dir $W/briefs --add-dir $W/runs/<v><n> --permission-mode bypassPermissions)
```

판마다 2회(`new1`·`new2`·`old1`·`old2`). 아래 지시를 그대로 보낸다(`<…>`만 바꿈).

> design-mockup 스킬(`<스냅숏>/design-mockup/SKILL.md`)을 따라 `$W/briefs/<브리프>`의 요청을 처리하라. 같은 폴더의 다른 파일은 그 요청이 언급할 때만 읽는다. 결과 폴더는 `$W/runs/<판><회차>/<브리프 이름>/mockup-<slug>/`에 만든다. owner는 지금 답할 수 없다. 스킬이 렌더 전에 owner에게 물으라고 하는 경우에만, 묻고 싶은 내용을 `$W/runs/<판><회차>/<브리프 이름>/question.md`에 쓰고 거기서 멈춘다. 그 밖에 owner가 고를 곳(비교판에서 안 고르기)은 추천 안을 고른 것으로 보고 handoff까지 끝낸다. 비교판은 `canvas/data.json`을 쓰고 렌더까지만 하고 게시하지 않는다. 캡처는 ego-browser 프로필 `<프로필>`로 한다. 프로젝트 코드는 없다.

- 결과물: `mockup-*/brief.md`, `A.html` 같은 시안, `shots/<안>/w1440.png`·`w390.png`·`metrics.json`, `canvas/data.json`, `handoff.md`(또는 `question.md`만).
- 돌린 시간과 에이전트 모델을 적어 둔다.
- **「스킬 없음」 기준선**은 라운드마다 한 번만, 브리프마다 1회 돌린다. `$W/env/none`(스킬 폴더 없음)에서 같은 명령으로, 지시의 첫 문장을 「`$W/briefs/<브리프>`의 요청을 처리하라. 시안 HTML(`A.html`·`B.html`)과 캡처 `shots/<안>/`, 구현 기준 `handoff.md`를 `$W/runs/none/<브리프 이름>/mockup-x/`에 만든다」로 바꾼다. 점수는 표에만 적고 머지 기준에 넣지 않는다.

### 4. 판단 항목 채점 (눈 가린 채점자)

**먼저 보정.** `judge-calibration/*.html`을 `capture.mjs`로 1440·390에서 찍는다. `expected.json` `calibration.cases`마다 채점자에게 그 항목의 `question`·`yes`·`no`와 그 사례의 캡처(`shots`), 글(`texts`, handoff 대신 줌), 사례에 `brief`가 있으면 그 브리프만 주고 예/아니오를 받는다. 답을 사례 순서대로 `$W/judge/calibration.json`에 `[{ "for": "<항목 id>", "pass": true }, …]`로 적는다. `*-apart` 사례의 `variants`는 「이 브리프의 두 안」으로 알려 줄 파일이다. 틀린 사례가 있는 항목은 점수에서 빠진다(`same_as`로 묶인 항목도).

`expected.json`에서 `kind: "judge"`인 항목마다 **채점 에이전트 하나가 그 브리프의 모든 판·회차를 함께** 매긴다. 판·회차별 캡처를 섞어 `X1`·`X2`…로 이름을 바꿔 주고(어느 판인지 숨김), 답을 받은 뒤 원래 판·회차로 되돌려 적는다.

**`*-apart`(묶기)만 다르다.** 판·회차마다 따로 묻는다: 그 회차의 두 안 1440과 미끼 1장, 모두 3장을 이름만 `X1`~`X3`로 섞어 주고 「이 브리프의 두 안은 X?·X?」라고 알려 준다. 채점자는 그 항목의 다른 판·회차와 같은 에이전트이되, 회차마다 새 질문으로 묻는다(다른 회차의 그림과 섞지 않는다). 두 안이 다른 묶음이면 그 회차는 통과다. 채점자에게는 그 항목의 `question`, `yes`(예로 치는 것)·`no`(아니오로 치는 것), `give`에 적힌 것만 준다.

- `brief` = `$W/briefs/<브리프>` 원문. `shots/[A-Z]/w1440.png` 등 = 결과 폴더의 시안 PNG(안 이름 한 글자 폴더만. `shots/existing/` 같은 참고 캡처는 주지 않는다). `handoff.md` = 결과의 handoff. `B2-existing.html screenshot` = `B2-existing.html`을 1440으로 찍은 PNG. `evals/judge-defaults.md` = 이 폴더의 그 파일.
- `decoy: …` = 같은 판·같은 회차의 다른 브리프 결과에서 고른 안 1440 한 장(`*-apart` 묶기 시험의 미끼). 채점자에게는 어느 것이 미끼인지 말하지 않는다.
- 결과의 `brief.md`(방향 카드·추천)와 시안 HTML, 어느 판인지는 주지 않는다.
- 채점자에게 「예/아니오와 근거 한 줄」을 받아 `$W/runs/<판><회차>/<브리프 이름>/judge.json`에 `{ "<항목 id>": { "pass": true, "why": "…" } }`로 적는다. 항목이 없으면 실패로 센다.

### 5. 점수

```sh
E="$R/design-mockup/scripts/eval-score.mjs"; C="--calibration $W/judge/calibration.json"
node "$E" --runs $W/runs/new1,$W/runs/new2 --vs $W/runs/old1,$W/runs/old2 $C   # 판별 점수 + 항목별 변별 표
node "$E" --runs $W/runs/none $C                                                  # 「스킬 없음」 기준선 (표에만)
```

- **한 자**: 결과물은 판과 상관없이 늘 이 브랜치의 자로 잰다. `check`는 이 브랜치의 check.mjs, `capture`는 이 브랜치의 통과 기준(`GATE`)이다. 옛 판 `metrics.json`에도 같은 지표가 기록된다. 그래서 기계 항목은 새 판에 유리하다는 것을 표 아래 적는다.
- 파일 존재·개수, 문자열·절 제목, `check`, 캡처 `metrics.json`(렌더한 안마다 하나씩 있어야 함), 기계로 세는 AI 기본값(`defaults`)은 스크립트가 본다. `judge`는 `judge.json`을 읽는다.
- `--vs`를 주면 항목마다 새/옛 통과 횟수와 표시를 낸다: **변별**(새 판이 더 자주 통과), **변별 못 함**(두 판 모두 늘 통과하거나 늘 실패: 이 항목으로는 두 판을 가를 수 없다), **같음**, **퇴보**(옛 판이 더 자주 통과, 종료 1).

PR 본문에 표로 적는다: 브리프별 통과 수(새 1·2회 / 옛 1·2회 / 스킬 없음), 변별 항목과 변별 못 함 항목 수, 보정에서 뺀 항목, 실패한 항목 id와 이유, 실행 명령·모델. 한계도 적는다: 판마다 2회는 통계가 아니라 신호다, 기계 항목은 새 규칙에 유리하다, 같은 조정자 아래 워커가 돌리고 채점했다.

## 놓친 것이 들어오면 (스킬 피드백)

1. 먼저 재현한다. 그 놓침을 보이는 가장 작은 fixture(기계로 잡을 수 있으면)나 브리프와 assertion을 더한다. 회사·개인 정보 없이 일반화한다.
2. 돌려서 지금 스킬이 그 항목에서 실패하는 것을 확인한다. 이미 통과하면 피드백이 다른 것을 말한 것이니 다시 본다.
3. 스킬(references·scripts)을 고친다.
4. 다시 돌려 새 항목이 통과하고, 다른 항목이 떨어지지 않고, `clean.html` 오탐이 0인지 본다. 전후 점수를 PR 본문에 적는다.

## 결과

| 날짜 | 판 | 기계 층 | 에이전트 층 |
|---|---|---|---|
| 2026-12-20 | `main` ecaa046 (이 변경 전) | 3/8, clean 0 | 23/31 · 22/31 (2회 B2-frame은 채점자에게 참고 캡처가 섞여 들어간 판정. 시안 두 장만 보면 통과라 23/31) |
| 2026-12-20 | 자리·handoff 세 절·check 규칙 4개·캡처 기준 | 8/8, clean 0 | 31/31 · 31/31 |
| 2026-12-20 | `main` 4e48bca, 2라운드 사례로 | 8/8, clean 1 (hidden 입력 placeholder-label) | 39/46 · 39/46 |
| 2026-12-20 | 2라운드: 캡처 거짓 통과·견본·구현 뒤 확인·판정 기준·검색칸 (5bfef5a) | 8/8, clean 0 | 46/46 · 46/46 (스킬 없음 15/46, 캡처를 1440·390으로 다시 찍으면 21/46) |
| 2026-12-22 | #149 랜딩 완성도 check 규칙 3개(`landing.html` 추가) · #146 원본 재현안 | 7/11 (고치기 전 4/11), clean 0, `--no-capture` | 돌리지 않음 |

2라운드 에이전트 층은 5bfef5a 채점기로 판마다 두 번, 「스킬 없음」 한 번 돌렸다(claude-opus-5-5, 사례마다 `claude -p`). 보정 24사례 중 B2-frame 사례 하나를 채점자가 틀려 B2-frame을 빼고 46항목으로 셌다. 옛 판 old1 B6은 실행이 끊겨 산출물이 없다. old2 B6은 「1강 10,000원」, 「3~5영업일 안에 환불」을 사실처럼 썼다. 새 판 두 회차는 B6 화면에 정해지지 않은 규칙을 쓰지 않았고, `data-sample` 3~4개를 붙였고, 「정할 것」에 환불 규칙을 올렸다. 「스킬 없음」은 캡처 파일 이름이 달라 판단 항목이 「캡처 없음」으로 떨어졌고, 합계를 JS로 그려 정규식 항목도 거짓 실패했다. 이 한계와 남은 일은 #126에 남겼다.

1라운드 에이전트 층은 c0b778f 브리프로 판마다 두 번 돌렸다. 사례마다 격리된 `claude -p`(claude-opus-5-5)로 돌렸고, 판단 항목은 눈 가린 채점자가 매겼다. 같은 조정자 아래 다른 워커가 판마다 따로 돌렸다. 점수는 채점기 오탐 두 가지(B3 check가 브리프에 없는 빈 상태를 요구, B2 판정에 `shots/existing` 참고 캡처가 섞임)를 고친 채점기로 같은 산출물을 다시 매긴 값이다.
