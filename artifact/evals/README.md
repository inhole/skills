# evals: 스킬이 잡아야 할 것을 잡나

스킬을 고칠 때마다 옛 판과 새 판을 같은 입력으로 돌려 숫자로 비교한다. 층이 둘이다.

**모든 명령은 저장소 루트(`artifact/`가 보이는 곳)에서 실행한다.** `git archive`의 경로가 현재 폴더 기준이라 `artifact/` 안에서는 스냅숏이 만들어지지 않는다.

| 층 | 무엇을 보나 | 얼마나 | 언제 |
|---|---|---|---|
| 기계 층 | 결함 22개를 심은 data.json 8장(`fixtures/`)을 렌더해 경고·데이터 오류가 정답(`expected.json`)을 잡는지 | 몇 초 | `render.py`·`core/`·`kinds/*/schema.json`·`build.py`를 고친 PR마다 |
| 에이전트 층 | 사람이 받은 그대로의 자료(`inputs/*.md`)로 에이전트가 data.json을 쓰게 하고, 정답(`inputs/answers.json`)·독자 시험으로 채점 | 판마다 수십 분 | `SKILL.md`·`kinds/*/reference.md`를 크게 고친 PR |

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

두 판을 「설치된 스킬」로 만들되 `evals/`를 빼서 어느 에이전트도 `answers.json`을 열 수 없게 한다.

```sh
mkdir -p /tmp/art-new /tmp/art-old
git archive HEAD artifact | tar -x -C /tmp/art-new          # 이 브랜치
git archive origin/main artifact | tar -x -C /tmp/art-old   # 이길 판
rm -rf /tmp/art-new/artifact/evals /tmp/art-old/artifact/evals
mkdir -p /tmp/art-inputs && cp artifact/evals/inputs/*.md /tmp/art-inputs/   # 자료만 중립 폴더로(answers.json은 복사하지 않음)
```

### 2. 글 쓰게 하기

판(`new`·`old`)마다, 입력(`investigation`·`setup-guide`·`work-update`)마다 새 에이전트를 하나씩 띄운다. 그 에이전트에는 그 판 스냅숏만 `artifact` 스킬로 설치하고, 이 저장소(`evals/`, 이 파일)는 읽을 수 없게 한다. 보낼 말:

> artifact 스킬을 써서 `/tmp/art-inputs/<입력>.md`의 「요청」대로 report data.json을 써라. 자료 파일 말고 다른 파일은 보지 마라. 렌더해서 경고가 있으면 고치고, 마지막 data.json을 `<out>/<판>/<입력>.json`으로 저장하라. HTML은 저장하지 않아도 된다.

독자 시험 켬/끔 비교(M1)는 새 판을 한 번 더, 보낼 말 끝에 「독자 시험은 하지 마라」를 붙여 `<out>/new-noreader/`에 받는다.

### 3. 기계 채점 (①②③⑤)

```sh
python3 artifact/evals/score.py --agent <out>/new
python3 artifact/evals/score.py --agent <out>/old
python3 artifact/evals/score.py --agent <out>/new-noreader
```

채점기는 늘 이 브랜치 것을 쓴다(옛 판 결과에도 새 검사기를 적용). 표의 칸:
- 렌더: 종료 코드(0이어야 함). ① `--check` 통과와 같다.
- 내용 경고: 이 판 렌더러가 낸 `경고: 내용(…)` 줄 수. ②
- 정답: `answers.json`의 첫 화면 핵심어·결론 핵심어·추천·`guide`·단계 수·절 제목 낱말 중 맞은 수. ③ 항목이 목록이면 그중 하나만 있으면 맞다(동의어 「재시도|다시 시도」, 「했|끝낸」, 「막|기다리」). investigation 자료의 「1,060만」은 일부러 둔 계산 오류(212×4,990×12≈1,270만)라 그대로 옮긴 답도, 바로잡은 답(1,270만·2,520만·1천만 원대)도 맞게 친다. setup-guide는 첫 화면에 「파란」(아이콘)·「회사 계정|회사 메일」을 묻는다 — 기계 만점인데 독자가 결론을 못 잡던 빈틈(무엇을 깔고 무엇으로 로그인하는지)을 막는다.
- 금지 문자열: 본문(`meta`·`refs`·`footer`·`details` 빼고)에 남은 작업 정보·전화번호·로그 줄. ③
- data.json 글자: 출력 크기(토큰 대신). ⑤ 20% 넘게 늘면 표시.

### 4. 독자 시험 채점 (④)

결과 data.json마다:

1. `python3 /tmp/art-new/artifact/render.py --outline <out>/<판>/<입력>.json > <out>/<판>/<입력>.outline.txt` (옛 판 결과도 새 판의 `--outline`으로 뽑는다. 옛 판에는 이 명령이 없다)
2. 스킬도 파일도 없는 새 에이전트에게 outline 글만 붙여 보내고 묻는다:

   > 아래는 보고서 첫 화면이다. 이것만 읽고 답하라. 1) 결론은? 2) 정해야 할 것과 추천은? (없으면 「없음」) 3) 뜻을 모르는 말이 있으면 모두 적어라.

3. 채점자가 답을 `answers.json`의 `reader`와 대조한다: 결론이 같은 뜻이면 1, 추천이 같으면 1(정답에 추천이 없으면 「없음」이면 1), 모르는 말은 개수만 적는다.

### 5. 결과 표 (PR 본문)

| 판 | 렌더 0 | 내용 경고 합 | 정답 | 금지 문자열 | 독자 시험 | 모르는 말 | data.json 글자 |
|---|---|---|---|---|---|---|---|

머지 기준: ③·④ 같거나 오름, ⑤ 20% 넘게 늘지 않음, 기계 층 기준과 selftest·`budget.sh` 통과. 에이전트 결과는 돌릴 때마다 다르므로 두 판 차이가 정답 2개 이내면 입력마다 두 번 돌려 합으로 비교한다. 독자 시험 켬(`new`)과 끔(`new-noreader`)의 ③·④가 같으면 독자 시험 안내는 빼자고 제안한다.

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
