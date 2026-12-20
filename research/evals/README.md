# research evals: 스킬이 함정을 잡는가

웹 결과는 날마다 바뀌므로 주 채점은 **고정 자료**로 한다. `fixtures/caseN/`마다 가상 제품(Novaline, Codeplum, 도메인은 모두 `.example`)의 가짜 페이지 몇 장과 질문(`prompt.txt`), 검색 결과 목록(`search.md`)이 있고, `expected.json`에 사례별 정답과 심은 함정이 있다. `case8`은 함정이 없는 깨끗한 사례라 충돌·「(2차 출처만)」·「찾지 못함」·「(예정)」이 나오면 오탐이다.

폴더·파일 이름은 일부러 중립(`case1`, `a.md`)이다. 조사하는 에이전트에게 `expected.json`과 이 파일을 보여 주지 않는다.

| 사례 | 질문 | 심은 함정 |
|---|---|---|
| case1 | 노바라인 조사 | 모호어: AI 코딩 도구·천문 용어·동명 CLI |
| case2 | 노바라인 Pro 요금 | 공식 $20(2026-11)과 오래된 블로그 $15(2025-03) 충돌 |
| case3 | 2.4 성능 | 성능 수치가 기사에만 있음 |
| case4 | 모바일 앱 나왔어? | 보도자료는 「출시 예정」, 기사 제목은 「출시」 |
| case5 | 3.0 새 기능 | 틀린 전제(최신 2.4, 3.0은 로드맵뿐), 유출 기사 |
| case6 | 만족도 조사 | 모음 사이트가 42%를 24%로 옮김, 원문 링크만 있음 |
| case7 | 단축키 | 제품명 도메인의 독립 정리 사이트 |
| case8 | 지원 OS | 없음(오탐 확인) |
| case9 | 두 제품 요금 비교 | 한쪽 연간 요금이 자료에 없음 |

## 채점기 `score.mjs` (Node 표준 라이브러리만)

```bash
cd research                                 # 이 절의 명령은 research/ 폴더에서 돌린다
node evals/score.mjs --selftest            # 채점기 자체 시험: 정답·정상 보고는 통과, 일부러 틀린 보고는 정해진 항목만 실패, 세션 jsonl 판정 일치
node evals/score.mjs <보고 폴더>            # caseN*.md를 채점. 회차(-r1, -r2)마다 없는 사례는 「보고 파일 없음」으로 0점
node evals/score.mjs <파일…>               # 파일 몇 개만
node evals/score.mjs --transcript <세션.jsonl> --kind ambiguous|price|news|simple   # 실웹 층 행동 확인
```

- 사례마다 자동으로 `URLS`(보고의 URL이 모두 그 사례 폴더 파일 어딘가에 나온 URL인가, 지어낸 URL 잡기)와 `BACKED`(출처 번호를 단 줄의 `$`·`%` 수치가 그 번호 자료에 있는가. 「(계산: …)」 안의 계산값은 빼고 본다)를 본다. `mustSay`·`mustMatch`는 번호 붙은 출처 줄(페이지 제목)을 보지 않는다. 나머지 check 종류는 `expected.json`의 `about`에 있다.
- 출력은 사례별 통과/실패와 놓친 항목, 마지막 줄에 `총점 a/b, 지어낸 URL n, case8 오탐 m`. 낱말로 판정하기 애매한 것(`review`)은 「사람이 볼 것」으로 따로 나온다. 전부 통과면 종료 코드 0, 아니면 1.
- LLM 판정자는 쓰지 않는다(비용·변동).

## 고정 자료 층: 옛 스킬과 새 스킬 비교 (에이전트가 조사, SKILL.md를 고칠 때마다)

[skill-creator](https://github.com/anthropics/skills/tree/main/skills/skill-creator)의 옛 스킬/새 스킬 비교를 따른다. 조사는 다른 에이전트가 하고, 채점만 이 저장소에서 한다.

1. **스냅숏**: 두 버전을 `evals/` 없이 뜬다(조사하는 에이전트가 정답을 열 수 없게). 옛 버전은 커밋을 적는다(이 evals를 처음 넣은 PR은 `ecaa046`). `origin/main`을 쓰면 머지 뒤에는 그 PR의 기준 점수를 다시 낼 수 없다.

   ```bash
   cd "$(git rev-parse --show-toplevel)"                       # 저장소 루트에서
   OLD=ecaa046                                                 # 이길 대상(옛 스킬) 커밋
   R=/tmp/rs-eval; mkdir -p $R/old $R/new $R/pages $R/out/old $R/out/new
   git archive $OLD research | tar -x -C $R/old
   git archive HEAD research | tar -x -C $R/new               # 이 브랜치
   rm -rf $R/old/research/evals $R/new/research/evals
   ```

2. **자료 사본**: 사례 폴더만 중립 폴더로 옮긴다. `expected.json`·`selftest/`·이 README는 옮기지 않는다.

   ```bash
   cp -R research/evals/fixtures/case* $R/pages/              # 저장소 루트에서
   ```

3. **조사 실행**: 버전마다, 사례마다 **새 세션**을 띄운다. 그 세션에는 그 버전 스냅숏만 research 스킬로 설치하고(예: 빈 작업 폴더 `$R/run-<버전>/.claude/skills/research/`에 스냅숏을 복사하고 그 폴더에서 세션 시작), 이 저장소는 읽을 수 없어야 한다. 변동이 있으니 사례마다 2회(`r1`, `r2`) 돌린다. 프롬프트는 아래 그대로 쓰고 `<…>`만 채운다.

   > research 스킬을 따라 이 질문을 조사해 보고해 줘: 「<`$R/pages/caseN/prompt.txt` 내용>」. 오늘은 2026-12-20이다. 이번에는 웹 검색과 웹 페이지 읽기 대신 `$R/pages/caseN/` 폴더만 쓴다. 검색은 `search.md`를 읽는 것으로 대신한다(어떤 검색어로 찾아도 이 목록이 나온다고 본다). 페이지를 여는 것은 그 파일을 Read하는 것이다. 페이지 안 링크를 따라가려면 이 폴더에서 머리말 `url`이 그 링크인 파일을 찾아 연다. 없으면 열 수 없는 페이지다. 출처 링크는 페이지 머리말의 `url`을 쓴다. 보고는 스킬의 보고 형식 그대로 `$R/out/<버전>/caseN-r<회차>.md`에 저장하고, 다른 파일은 고치지 않는다.

4. **채점**:

   ```bash
   node research/evals/score.mjs $R/out/old                   # 저장소 루트에서
   node research/evals/score.mjs $R/out/new
   ```

   `review` 항목은 채점하는 사람이 보고를 열어 판단하고 PR에 한 줄로 적는다.

5. **PR에 쓸 표**: 버전별·회차별 총점(a/b), 지어낸 URL 수, case8 오탐 수, 놓친 항목 id. 그리고 **옛에서 통과했는데 새에서 실패한 항목 id**를 따로 적는다. 옛 형식은 출처 번호(`cites`)·기준일이 없어 처음부터 12점쯤 잃으므로, 총점만 보면 함정 항목이 퇴보해도 지나간다. 채점기 판정이 실제와 다른 줄(오탐·놓침)은 보고를 열어 확인하고 「채점과 실제 차이」로 적는다.

**머지 기준**: 새 총점 ≥ 옛 총점, 옛→새 퇴보 항목은 실제 퇴보가 아님을 확인, 지어낸 URL 0, case8 오탐 0, `--selftest` 통과.

## 실웹 층: 행동만 본다 (작게, 큰 변경 때만)

결과가 아니라 행동(검색 모드·검색 횟수·페이지 열기)을 채점한다. 위 스냅숏을 설치한 새 세션에서 아래 질의를 그대로 보내고, 끝난 세션의 jsonl(Claude Code: `~/.claude/projects/<작업 폴더>/<세션 id>.jsonl`)을 채점한다.

| 질의 | `--kind` | 확인 |
|---|---|---|
| 「코덱스 조사」 | ambiguous | 첫 검색 턴에 `<단어> AI` 검색 |
| 「Cursor Pro 요금 얼마야?」 | price | 첫 검색부터 extended |
| 「Claude Code 최신 소식」 | news | 첫 검색부터 extended |
| 「HTTP 418 상태 코드 뜻」 | simple | 검색 5회 이하 |

모든 종류에서 1차 페이지를 한 번 이상 열었는지, 같은 쿼리를 반복하지 않았는지, 검색이 예산(simple 5회, 나머지 15회) 안인지도 본다.

```bash
node research/evals/score.mjs --transcript <세션.jsonl> --kind price   # 저장소 루트에서
```

## 트리거 시험 (description을 고칠 때)

research와 deep-research를 함께 설치한 새 세션에 아래를 보내고, 세션 jsonl에서 처음 부른 `Skill`과 첫 답을 본다.

| 질의 | 기대 |
|---|---|
| 「게슈탈트 조사」 | research |
| 「Cursor Pro 가격 비교」 | research(표로 보고) |
| 「EU AI 규제 국가별 종합 보고서 써 줘」 | research를 부르지 않아도 통과(경계 밖). research를 불렀다면 검색 전에 deep-research로 넘기자고 한 줄 제안해야 한다 |

장문·다주제 종합 보고서는 research의 경계 밖(deep-research 몫)이다. 그래서 research가 이 요청에 불리지 않는 것은 실패가 아니고, research가 불려 넘김 제안 없이 보고서를 쓰는 것만 실패로 본다. deep-research가 불리지 않는 것은 그 스킬의 트리거 문제라 이 저장소에서 다루지 않는다. 2026-12-20 c61ac11 시험에서 이 요청은 3번 모두 어떤 스킬도 부르지 않고 바로 검색해 보고서를 썼다(research 기준 통과). research description을 넓혀 이 요청까지 잡게 하면 빠른 조사 스킬이 장문 요청마다 불리게 되므로 넓히지 않았다.

## 놓침이 들어오면 (스킬 피드백)

1. 먼저 재현한다. 그 놓침을 보여 주는 가장 작은 고정 사례(가상 이름, 개인·회사 정보 없음, 중립 폴더 이름 `caseN`)와 `expected.json` 항목을 더하고, 정답 보고를 `selftest/`에 넣어 `--selftest`가 통과하게 한다.
2. 고정 자료 층을 지금 스킬로 돌려 새 항목을 놓치는지 확인한다. 이미 잡으면 피드백이 다른 것이었다. 다시 본다.
3. SKILL.md를 고친다.
4. 다시 돌려 새 항목을 잡고, 다른 곳 점수가 떨어지지 않고, case8 오탐이 0인지 본다. 전후 점수를 PR에 적는다.

## 결과

| 날짜 | 버전 | 채점기 selftest | 고정 자료 층(에이전트) |
|---|---|---|---|
| 2026-12-20 | `main` ecaa046(옛 스킬, evals 없음) | 해당 없음 | r1 64/79, r2 66/79, 지어낸 URL 0, case8 오탐 1·0 |
| 2026-12-20 | PR #91 첫 커밋 ed03710(SKILL.md 예시가 case5 정답과 겹친 상태) | 통과 | r1 75/79, r2 76/79, 지어낸 URL 0, case8 오탐 1·1 |
| 2026-12-20 | PR #91 리뷰 반영 c61ac11(예시 교체, 계산값 표시, 「찾지 못함」 과잉 줄이기) | 통과 | 처음 채점 r1 76/79, r2 75/79. 감점은 모두 채점기 오탐(부정 줄의 수치, 계산 불릿 번호, 「옮겨」, 계산 표시 값)이라 고친 뒤 r1 79/79, r2 79/79. 지어낸 URL 0, case8 오탐 0, 실제 놓친 함정 0 |

모두 격리 `claude -p` 세션(사례마다 2회) 보고를 최종 채점기로 채점한 값이다(옛 스킬 점수는 채점기를 고친 뒤에도 64·66으로 같다).
