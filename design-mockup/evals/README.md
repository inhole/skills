# evals: 스킬을 고친 뒤 더 나아졌나

design-mockup은 결과를 만드는 스킬이라 「잡음·놓침」 대신 assertion 통과 수로 센다. 두 층이 있다.

- **기계 층**(`fixtures/`): 결함을 심은 시안 6장과 결함 없는 `clean.html`. `check.mjs`와 캡처 통과 기준(`references/variants.md` §3)만 시험한다. 몇 분, `scripts/`나 §3을 고치는 PR마다 돌린다.
- **에이전트 층**(`briefs/`): 고정 요구 6장(B1–B5, B4b). 스킬 전체를 실제로 돌려 결과 폴더를 채점한다. SKILL.md·references를 크게 고칠 때 돌린다.

정답은 `expected.json`에 있다. 스킬을 돌리는 에이전트와 채점 에이전트에게 `expected.json`과 이 파일을 보여 주지 않는다. fixture의 파일 이름·id는 답이 드러나지 않게 중립으로 지었다.

머지 기준: 기계 층은 새 판 통과 수 ≥ 옛 판, `clean.html` 오탐 0. 에이전트 층은 새 판 통과 수 ≥ 옛 판. 기존 `node scripts/selftest.mjs` 통과.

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
R=<이 저장소>; W=/tmp/dm-eval; mkdir -p $W/new $W/old $W/briefs $W/runs/new $W/runs/old $W/judge
git -C $R archive HEAD design-mockup | tar -x -C $W/new            # 이 브랜치
git -C $R archive origin/main design-mockup | tar -x -C $W/old     # 이전 판
rm -rf $W/new/design-mockup/evals $W/old/design-mockup/evals       # 정답 숨김
for v in new old; do git -C $R archive HEAD ui-ux-polish artifact | tar -x -C $W/$v; rm -rf $W/$v/ui-ux-polish/evals; done
```

- 두 스냅숏 모두 `ui-ux-polish`·`artifact`를 옆에 둔다(캡처·비교판). 이 둘은 두 판이 같은 것을 쓴다.
- 정답 파일(`expected.json`, 이 README, `judge-defaults.md`)은 스냅숏 안에도, 아래 중립 폴더에도 없어야 한다.

### 2. 요구를 중립 폴더로

```sh
cp $R/design-mockup/evals/briefs/* $W/briefs/
```

브리프는 `$W/briefs/`에서 읽게 하고, 결과는 `$W/runs/<판>/<브리프 이름(.md 뺌)>/`에 쓰게 한다.

### 3. 스킬 돌리기 (판마다, 브리프마다 새 에이전트)

에이전트는 그 판의 스냅숏만 design-mockup 스킬로 설치돼 있어야 하고(`$W/<판>/design-mockup`을 스킬 폴더로), 이 저장소를 읽을 수 없어야 한다. 서로 다른 세션에서 돌리고, 같은 세션에서 두 판을 잇달아 돌리지 않는다. 아래 지시를 그대로 보낸다(`<…>`만 바꿈).

> design-mockup 스킬(`<스냅숏>/design-mockup/SKILL.md`)을 따라 `$W/briefs/<브리프>`의 요청을 처리하라. 같은 폴더의 다른 파일은 그 요청이 언급할 때만 읽는다. 결과 폴더는 `$W/runs/<판>/<브리프 이름>/mockup-<slug>/`에 만든다. owner는 지금 답할 수 없다. 스킬이 렌더 전에 owner에게 물으라고 하는 경우에만, 묻고 싶은 내용을 `$W/runs/<판>/<브리프 이름>/question.md`에 쓰고 거기서 멈춘다. 그 밖에 owner가 고를 곳(비교판에서 안 고르기)은 추천 안을 고른 것으로 보고 handoff까지 끝낸다. 비교판은 `canvas/data.json`을 쓰고 렌더까지만 하고 게시하지 않는다. 캡처는 ego-browser 프로필 `<프로필>`로 한다. 프로젝트 코드는 없다.

- 결과물: `mockup-*/brief.md`, `A.html` 같은 시안, `shots/<안>/w1440.png`·`w390.png`·`metrics.json`, `canvas/data.json`, `handoff.md`(또는 `question.md`만).
- 돌린 시간과 에이전트 모델을 적어 둔다.

### 4. 판단 항목 채점 (눈 가린 채점자)

`expected.json`에서 `kind: "judge"`인 항목마다, 판·브리프마다 채점 에이전트를 새로 띄운다. 채점자에게는 그 항목의 `question`과 `give`에 적힌 것만 준다.

- `brief` = `$W/briefs/<브리프>` 원문. `shots/[A-Z]/w1440.png` 등 = 결과 폴더의 시안 PNG(안 이름 한 글자 폴더만. `shots/existing/` 같은 참고 캡처는 주지 않는다). `handoff.md` = 결과의 handoff. `B2-existing.html screenshot` = `B2-existing.html`을 1440으로 찍은 PNG. `evals/judge-defaults.md` = 이 폴더의 그 파일.
- 결과의 `brief.md`(방향 카드·추천)와 시안 HTML, 어느 판인지는 주지 않는다. 두 판의 PNG를 섞어 이름을 `X1`·`X2`로 바꿔 주면 더 좋다.
- 채점자에게 「예/아니오와 근거 한 줄」을 받아 `$W/runs/<판>/<브리프 이름>/judge.json`에 `{ "<항목 id>": { "pass": true, "why": "…" } }`로 적는다. 항목이 없으면 실패로 센다.

### 5. 점수

```sh
node "$R/design-mockup/scripts/eval-score.mjs" --runs $W/runs/new
node "$R/design-mockup/scripts/eval-score.mjs" --runs $W/runs/old --gate contrast,overflow,clipped   # 옛 판 통과 기준
```

- 파일 존재·개수, 문자열·절 제목, `check`(채점은 늘 이 브랜치의 check.mjs로 한다: 결과물의 품질을 같은 자로 잰다), 캡처 `metrics.json`은 스크립트가 본다. `judge`는 `judge.json`을 읽는다.
- `capture` 항목은 판마다 그 판의 통과 기준(`--gate`)으로 본다.

PR 본문에 표로 적는다: 브리프별 통과 수(새/옛), 실패한 항목 id와 이유. 실행마다 결과가 달라지므로 두 판 차이가 2개 이하이면 브리프마다 두 번씩 돌려 합계로 비교한다. 같은 사람(에이전트)이 두 판을 돌렸거나 채점했으면 그 한계를 함께 적는다.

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

에이전트 층은 c0b778f 브리프로 판마다 두 번 돌렸다. 사례마다 격리된 `claude -p`(claude-opus-5-5)로 돌렸고, 판단 항목은 눈 가린 채점자가 매겼다. 같은 조정자 아래 다른 워커가 판마다 따로 돌렸다. 점수는 채점기 오탐 두 가지(B3 check가 브리프에 없는 빈 상태를 요구, B2 판정에 `shots/existing` 참고 캡처가 섞임)를 고친 채점기로 같은 산출물을 다시 매긴 값이다.
