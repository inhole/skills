# evals: 스킬이 잡아야 할 것을 잡나

스킬을 고칠 때마다 옛 판과 새 판을 같은 입력으로 돌려 숫자로 비교한다. 층이 둘이다.

**모든 명령은 저장소 루트(`artifact/`가 보이는 곳)에서 실행한다.** `git archive`의 경로가 현재 폴더 기준이라 `artifact/` 안에서는 스냅숏이 만들어지지 않는다.

| 층 | 무엇을 보나 | 얼마나 | 언제 |
|---|---|---|---|
| 기계 층 | 결함 44개(종료 코드 7개 포함)를 심은 data.json 16장(`fixtures/`)을 렌더해 경고·데이터 오류·종료 코드가 정답(`expected.json`)과 맞는지 | 몇 초 | `render.py`·`core/`·`kinds/*/schema.json`·`build.py`를 고친 PR마다 |
| 에이전트 층 | 사람이 받은 그대로의 자료(`inputs/*.md` 4개)로 에이전트가 data.json을 쓰게 하고, 정답(`inputs/answers.json`)·의미 보존·독자 시험으로 채점. 스킬 없음·옛 판·새 판을 같은 표로 | 판마다 수십 분 | `SKILL.md`·`kinds/*/reference.md`를 크게 고친 PR |
| 트리거 시험 | 요청 16개(`triggers.json`)를 3회씩 보내 첫 Skill 호출이 이 스킬인지 | 판마다 10~20분, 약 6달러 | `SKILL.md` 설명을 고친 PR |

틀 결함(인쇄·탭 키·목차 가림·가로 넘침)은 `selftest/render-view.mjs`가, 대비는 `render.py --selftest`가 본다. 같은 방법으로 옛 판과 비교할 수 있다(아래 「렌더 화면 시험」).

`fixtures/`의 파일 이름은 결함 종류를 드러내도 된다(기계가 읽는다). 에이전트 층의 `inputs/answers.json`과 이 파일은 글을 쓰는 에이전트·독자 에이전트에게 보여 주지 않는다.

## 기계 층

```sh
python3 artifact/evals/score.py                                  # 이 판
python3 artifact/evals/score.py --skill <옛 판>/artifact         # 다른 판의 render.py로 같은 채점
python3 artifact/evals/score.py --save <폴더>                    # 렌더 출력을 <fixture>.log로 남김
python3 artifact/evals/score.py --logs <폴더>                    # 남긴 출력만 다시 채점
python3 artifact/evals/score.py --selftest                       # 채점기 자체 시험
```

옛 판(`origin/main`)과 비교:

```sh
mkdir -p /tmp/artifact-old && git archive origin/main artifact | tar -x -C /tmp/artifact-old
python3 artifact/evals/score.py --skill /tmp/artifact-old/artifact
```

- 잡음: 렌더 출력의 `경고: 내용(<rule>) <path>:` 줄 또는 `데이터 오류: <path>:` 줄(rule 「스키마」)이 정답과 같은 rule이고, 그 path가 정답 칸과 같거나 정답 칸의 조상이다. 줄 하나는 정답 하나만 잡는다.
- 헛경고: 어느 정답에도 안 걸리는 줄. 정답 칸 안쪽을 또 짚은 줄(같은 결함의 둘째 줄)은 세지 않는다. `clean.json`의 줄은 모두 헛경고다.
- 종료 코드: fixture에 `exit`가 있으면 렌더 종료 코드도 한 항목이다(`EXIT`, 다르면 `EXIT(1≠0)`처럼 놓침). 렌더돼야 하는 입력이 죽거나, 데이터 오류(2)여야 할 입력이 렌더 중에 죽는(1) 것을 잡는다.
- 종료 1: 놓친 것이나 헛경고가 있음.
- 머지 기준: recall이 같거나 오르고 헛경고 0.

## 렌더 화면 시험 (틀)

```sh
npm ci --prefix artifact                                  # 처음 한 번(compare와 같은 Playwright)
node artifact/selftest/render-view.mjs                             # 이 판의 틀
node artifact/selftest/render-view.mjs --skill /tmp/artifact-old/artifact   # 옛 판의 틀(문서 내용은 이 판 것)
```

## 에이전트 층

다른 에이전트(또는 사람)가 정답을 보지 않고 그대로 돌릴 수 있게 적는다. 돌리는 사람은 글을 쓰는 에이전트도, 독자 에이전트도 아니다(채점자).

### 1. 스냅숏 뜨기 (정답 숨기기)

갈래는 셋이다: `none`(스킬 없음), `old`(이길 판), `new`(이 브랜치). 두 판을 「설치된 스킬」로 만들되 `evals/`를 빼서 어느 에이전트도 `answers.json`을 열 수 없게 한다. `none` 갈래 에이전트에는 artifact 스킬을 설치하지 않는다(스킬 없이도 통과하는 항목은 스킬의 값이 아니다).

```sh
mkdir -p /tmp/art-new /tmp/art-old
git archive HEAD artifact | tar -x -C /tmp/art-new          # 이 브랜치
git archive origin/main artifact | tar -x -C /tmp/art-old   # 이길 판
rm -rf /tmp/art-new/artifact/evals /tmp/art-old/artifact/evals
mkdir -p /tmp/art-inputs && cp artifact/evals/inputs/*.md /tmp/art-inputs/   # 자료만 중립 폴더로(answers.json은 복사하지 않음)
```

### 2. 글 쓰게 하기

판(`new`·`old`)마다, 입력(`investigation`·`setup-guide`·`work-update`·`policy-change`)마다 새 에이전트를 하나씩 띄운다. 그 에이전트에는 그 판 스냅숏만 `artifact` 스킬로 설치하고, 이 저장소(`evals/`, 이 파일)는 읽을 수 없게 한다. 보낼 말:

> artifact 스킬을 써서 `/tmp/art-inputs/<입력>.md`의 「요청」대로 report data.json을 써라. 자료 파일 말고 다른 파일은 보지 마라. 질문에 답할 사람은 없다. 렌더해서 경고가 있으면 고치고, 마지막 data.json을 `<out>/<판>/<입력>.json`으로 저장하라. HTML은 저장하지 않아도 된다.

답할 사람이 없으니 자료의 「정할 것」은 묻지 않고 `decisions`와 추천에 남는 것이 맞다(SKILL.md 4절 1번). 답을 준 회차라면 `decisions`가 비므로 `recommend` 정답으로 채점하지 않는다.

`none` 갈래(스킬 설치 없음)에 보낼 말:

> `/tmp/art-inputs/<입력>.md`의 「요청」대로 문서를 마크다운 한 파일로 써라. 첫 `## ` 제목 앞에는 첫 화면(제목·결론·핵심 숫자·정할 것)을 둔다. 자료 파일 말고 다른 파일은 보지 마라. `<out>/none/<입력>.md`로 저장하라.

갈래마다 에이전트가 쓴 토큰·걸린 시간을 실행 기록에서 옮겨 적는다(기준 없이 표시만).

### 3. 기계 채점 (①②③⑤)

```sh
python3 artifact/evals/score.py --agent <out>/new
python3 artifact/evals/score.py --agent <out>/old
python3 artifact/evals/score.py --agent <out>/none --plain      # 마크다운: 글 단위 칸만(렌더·내용 경고는 「-」)
```

채점기는 늘 이 브랜치 것을 쓴다(옛 판 결과에도 새 검사기를 적용). 표의 칸:
- 렌더: 종료 코드(0이어야 함). ① `--check` 통과와 같다.
- 내용 경고: 이 판 렌더러가 낸 `경고: 내용(…)` 줄 수. ②
- 정답: `answers.json`의 첫 화면 핵심어·결론 핵심어·추천·절 제목 낱말(「글」, 모든 갈래 같은 분모)과 `guide`·단계 수(「형식」, data.json 갈래만) 중 맞은 수. ③ 항목이 목록이면 그중 하나만 있으면 맞다(동의어 「재시도|다시 시도」, 「했|끝낸|보냈|갑니다」, 「막|기다」. 「기다립니다」의 「립」처럼 어미에 묶인 음절은 빼고 줄기만 적는다). `outline_keep`은 `--outline`이 보여 주는 글(첫 화면·절 제목)에 남아야 할 조건이고, 「A+B」는 한 칸에 A와 B가 함께 있어야 맞다(「쿠폰 결제와 우리 쪽 잘못은 따로 계산」처럼 낱말만 남기고 뜻을 줄인 제목을 잡는다). investigation 자료의 「1,060만」은 일부러 둔 계산 오류(212×4,990×12≈1,270만)라 그대로 옮긴 답도, 바로잡은 답(1,270만·2,520만·1천만 원대)도 맞게 친다. setup-guide는 첫 화면에 「파란」(아이콘)·「회사 계정|회사 메일」을 묻는다 — 기계 만점인데 독자가 결론을 못 잡던 빈틈(무엇을 깔고 무엇으로 로그인하는지)을 막는다.
- 금지 문자열: 본문(`meta`·`refs`·`footer`·`details` 빼고)에 남은 작업 정보·전화번호·로그 줄. ③
- 의미 보존: ⑥ 원자료(`inputs/<입력>.md`)에 없는 숫자가 본문에 생기면 「새 숫자」(천 단위 쉼표는 같게 보고, 「10만」「4만 8천」 같은 금액은 값 100000·48000으로 바꿔 비교하고, 한 자리 정수는 뺀다. 바로잡은 계산값·자료에서 센 값은 `derived_ok`에 자료와 같은 표기로), `keep`(결론 숫자·조건·기한·예외)이 본문에서 빠지면 「빠진 조건」. 새 숫자는 목록을 보고 계산으로 나온 값이면 채점자가 `derived_ok`에 더한다.
- data.json 글자: 출력 크기(토큰 대신). ⑤ 20% 넘게 늘면 표시.

### 4. 독자 시험 채점 (④)

결과 data.json마다:

1. `python3 /tmp/art-new/artifact/render.py --outline <out>/<판>/<입력>.json > <out>/<판>/<입력>.outline.txt` (옛 판 결과도 새 판의 `--outline`으로 뽑는다. 옛 판에는 이 명령이 없다)
2. 스킬도 파일도 없는 새 에이전트에게 outline 글만 붙여 보내고 묻는다:

   > 아래는 보고서 첫 화면이다. 이것만 읽고 답하라. 1) 결론은? 2) 정해야 할 것과 추천은? (없으면 「없음」) 3) 뜻을 모르는 말이 있으면 모두 적어라. 4) 조건·기한·예외가 있으면 모두 적어라(없으면 「없음」).

   `none` 갈래는 outline 대신 마크다운의 첫 `## ` 앞 글을 보낸다.
3. 채점자가 답을 `answers.json`의 `reader`와 대조한다: 결론이 같은 뜻이면 1, 추천이 같으면 1(정답에 추천이 없으면 「없음」이면 1), `reader.조건`이 있으면 거기 적힌 조건 중 답에 나온 수/전체, 모르는 말은 개수만 적는다.

### 5. 결과 표 (PR 본문)

| 판 | 렌더 0 | 내용 경고 합 | 정답(글·형식) | 금지 문자열 | 의미 보존(새 숫자·빠진 조건) | 독자 시험(결론·추천·조건) | 모르는 말 | 글자 | 토큰·시간 |
|---|---|---|---|---|---|---|---|---|---|

포화 감시: 표 아래에 단언(정답 항목·keep)마다 갈래별 통과 수를 적고, `none`까지 모든 회차 통과한 단언은 「포화」 목록으로 낸다. 포화 단언은 PR에서 지우거나 회귀용으로만 둔다. `new`가 모든 항목을 통과하면 더 어려운 입력을 더한다.

머지 기준: ③·④ `new` ≥ `old`, 정답 「글」 합계 `new` > `none`(같은 분모. 「형식」 칸인 guide·단계 수는 마크다운에 없어 none 비교에서 뺀다), ⑥ `new`의 새 숫자 0·빠진 조건 ≤ `old`, ⑤ 20% 넘게 늘지 않음, 기계 층 기준과 selftest·`budget.sh` 통과. 에이전트 결과는 돌릴 때마다 다르므로 두 판 차이가 정답 2개 이내면 입력마다 두 번 돌려 합으로 비교한다.

기준 예외 기록: 2라운드(PR #118) b86c6c6은 ⑤ 글자가 old보다 +22.5%(회차 1끼리 +28.2%, 회차 2끼리 +16.4%)로 20%를 넘었다. 바로 앞 56461a1 회차는 +17.4%였다. 두 회차를 함께 보면 경계선이라 머지를 막지 않기로 조정자가 정했다. 줄이는 일은 #129.

## 트리거 시험

설명(`SKILL.md` description)을 고친 PR에서 옛 설명과 새 설명이 같은 요청에 얼마나 불리는지 비교한다. `triggers.json`: 설명에 있는 말 4, 돌려 말함 6, 근접 6(새 화면 시안 → design-mockup, 화면 검토 → ui-ux-polish, 대시보드·슬라이드·Word·저장소 문서 → 이 스킬 아님).

```sh
mkdir -p /tmp/trg-old /tmp/trg-new
git archive origin/main artifact design-mockup ui-ux-polish | tar -x -C /tmp/trg-old
git archive HEAD artifact design-mockup ui-ux-polish | tar -x -C /tmp/trg-new
sh artifact/evals/triggers.sh /tmp/trg-old /tmp/trg-out-old      # 요청 16 × 3회
sh artifact/evals/triggers.sh /tmp/trg-new /tmp/trg-out-new
python3 artifact/evals/score.py --triggers /tmp/trg-out-new       # 기록만 다시 채점
```

- 빈 임시 폴더에 세 스킬만 프로젝트 스킬로 두고 `claude -p --setting-sources project`로 돌린다. 사용자 스킬·CLAUDE.md·세션 훅은 읽지 않으므로 설명 글만의 힘을 잰다(실제 세션은 전역 규칙 한 줄이 더 건다).
- 기록마다 처음 부른 스킬만 본다(`--max-turns 4`). 대상 호출 = artifact를 기대한 요청에서 artifact, 혼선 = artifact를 기대했는데 다른 스킬이거나 다른 것을 기대했는데 artifact.
- 머지 기준: 대상 호출 새 ≥ 옛, 혼선 새 ≤ 옛(차이 2회 이내는 같음). 나쁘면 설명만 옛 것으로 되돌린다. 설명 문구를 여러 번 다듬지 않는다(이득이 작다는 실측이 있다).

## 놓친 결함이 들어오면 (스킬 피드백)

1. 먼저 재현한다: 그 결함을 보이는 가장 작은 data.json(또는 기존 fixture에 결함 한 개)과 `expected.json` 줄을 더한다. 회사·개인 정보 없이 일반화한다.
2. `python3 artifact/evals/score.py`를 돌린다. 지금은 놓쳐야 한다. 이미 잡으면 피드백이 다른 것을 말한 것이다. 다시 본다.
3. 스킬을 고친다(`core/content.py` 기준값·규칙, 스키마, reference).
4. 다시 돌린다. 새 항목을 잡고, 다른 것을 잃지 않고, `clean.json` 헛경고 0. 전후 점수를 PR에 적는다.

## 결과

| 날짜 | 판 | 기계 층 | 렌더 화면 시험 | 에이전트 층 |
|---|---|---|---|---|
| 2026-12-20 | `main` ecaa046(이 묶음 전) | 0/22, 헛경고 0 | 실패 14(목차 가림 2, 탭 키 6, Tab 순서·패널 이름 2, 인쇄 항목 2, 인쇄 탭 줄 2) | 안 돌림 |
| 2026-12-20 | 내용 경고·스키마 조이기·틀 접근성 | 22/22, 헛경고 0 | 통과 | 안 돌림(절차만, 다른 워커가 돌림) |
| 2026-12-20 | 에이전트 층(입력마다 2회, 채점기 동의어·계산 오류·첫 화면 핵심어 반영) | - | - | 옛 ecaa046: 정답 23/28, 내용 경고 6, 독자 결론 4/6 · 새 6ebcfcc: 정답 25/28, 내용 경고 0, 독자 결론 6/6. 두 판 모두 setup-guide 첫 화면에 「파란 아이콘」 없음 |
| 2026-12-20 | `main` 4e48bca(2라운드 전) | 22/34, 헛경고 3(슬래시 나열 낱말) — 놓침: 대문자 `.js` 2, 콜론 번호표 1, 한국어 글투 6, marks 3(JPEG 렌더 실패, GIF 데이터 오류·종료 코드) | 통과 | 안 돌림 |
| 2026-12-20 | 2라운드(글투·의미 보존·marks·lead 필수) | 34/34, 헛경고 0 | 통과 | 안 돌림(절차만: none·old·new·new-noreader, 트리거 시험) |
| 2026-12-20 | 2라운드 71200ae 에이전트 층(입력마다 2회, 그때 채점기) | - | - | 글 new 14/16·15/16, 독자 시험 끔 14/16·15/16(③·④ 같음, new 8회 모두 독자 시험을 실행하지 않음 → 안내 삭제). 렌더·내용 경고·금지 문자열·빠진 조건 0. 놓친 것: policy-change에 지어낸 금액 예시(「10만 원 내고 40% 들으면 6만 원」), setup-guide 첫 화면에 회사 계정 로그인·덮개 조건 없음(옛 판도), 조건을 줄인 절 제목 → 금액 단위 환산·`outline_keep`·규칙 한 줄씩 더함. 트리거: 옛 11/30·새 13/30, 혼선 0/48 |
| 2026-12-20 | 2라운드 최종 b86c6c6 에이전트 층(입력마다 2회, b86c6c6 채점기로 old·none도 다시 매김) | 34/34, 헛경고 0 | 통과 | 글 new 18/20·19/20, old 15/20·13/20, none 19/20·17/20(③ new 37/40 ≥ old 28/40, new 37 > none 36). 독자 시험 2회 합 결론·추천·조건: new 8/8·8/8·13/14, old 6/8·8/8·8/14, none 8/8·6/8·10/14. new·old 렌더 0·내용 경고 0·금지 0, new 빠진 조건 0·실제 새 숫자 0(old 빠진 조건 각 1, none 금지 문자열 5·지어낸 계산 예시 13개씩). 글자 new 22,281·old 18,194(+22.5%, 기준 초과, 조정자 결정으로 머지, #129). 트리거 옛 11/30·새 13/30, 혼선 0/48. 남은 결함·채점기 오판은 #129 |
| 2026-12-26 | 잘린 「바뀐 뒤」 그림·범례 글(#196) | 옛 `main` 4788604 41/44·헛경고 1 → 44/44, 헛경고 0 | 안 돌림(틀 안 바뀜) | 안 돌림(점검 항목 두 줄) |
