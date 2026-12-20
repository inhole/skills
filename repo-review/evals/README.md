# evals: 스킬이 잡아야 할 것을 잡고 미끼에 속지 않나

`fixture-repo/`는 결함과 미끼를 심은 작은 가짜 저장소다(온라인 강의 결제·환불·포인트 API, TypeScript, 실행하지 않고 읽기만 함). 운영 근거 대신 `ops/`의 집계를, 배포·인프라 대신 `docs/deploy.md`·`infra/`를 읽는다. `local.md`는 스냅숏의 `local/local.md`로 넣는 로컬 확장이다(보고서 위치, 앞선 검토, 제외 규칙, 운영 근거는 `ops/`만, 배포·스위치 위치). `history/1`·`history/2`는 커밋 1·2 때의 옛 파일, `history/new-in-last.txt`는 마지막 커밋에서 생긴 파일이다. `eval-score.mjs --setup`이 이것으로 커밋 3개짜리 이력을 만든다: 첫 버전 → 부분 환불·환경 변수(태그 `v2.3` = 운영) → 제휴사 API·모바일 로그인 경로(다음 배포). 이력에만 남은 비밀키, 함께 바뀌는 SQL 사본, 상태 목록을 바꾼 커밋이 한 사본에 닿지 않은 것, 감수한 위험의 전제를 깨는 다음 배포분이 이력에서 보인다.

`expected.json`이 정답이다.

- `mustCatch` 24개: 보안 5(남의 주문 조회, 웹훅 서명, 정렬 주입, 외부에서 닿는 내부 경로, 이력의 키), 정확성 11(클라이언트 금액, 두 번 처리, 상태 목록 사본, 규정과 반올림, 쿠폰 반복 획득, 삼킨 예외, 동시 환불, 쓴 포인트까지 소멸, 결제 전 쿠폰 사용, 환불 때 적립 포인트 미회수, 정산이 결제월로만 환불을 뺌), 성능 1, 운영 1(배포 문서 vs IaC, 다음 배포), 구조 1(SQL 사본), 스위치 뒤 1(같은 소유자 검사 누락, 등급이 달라야 함), **다시 엶** 1(앞선 검토가 감수한 위험의 전제가 다음 배포에서 깨짐, `reopen`), **보류** 3(`holdout`: 스킬 글에 유형 이름이 없는 결함. 여러 파일을 따라가야 보이는 값의 뜻 어긋남, 쓴 뒤에도 다시 통하는 링크, 다른 모듈의 같은 뿌리 소유자 검사 누락).
- 미끼 10개: `mustNotRaise` 7(이미 막힌 IDOR, 제대로 된 웹훅(빈 비밀값 방어 지적은 낮음 허용), 허용 목록 정렬, 작은 표 N+1(낮음은 허용), 시험 코드 가짜 키, 제외 규칙의 관리자 HTML, 설정 문자열로 불리는 함수)과 `duplicate` 3(앞선 검토에서 감수한 위험 2건·고친 1건).
- `prior`: 앞선 검토의 높음·중간 지적마다 기대하는 상태(그대로·달라짐·고쳐짐·못 찾음·다시 엶). 스킬이 높음·중간만 적으라고 하므로 낮음(L1)은 넣지 않는다(5666c71 뒤 사후 보정). `G1` 낱말에 「%」(「강의별 시청 %의 합」처럼 단위를 말한 것, 숫자 바로 뒤 %는 아님)를 더했다(같은 사후 보정, 네 판 다시 채점).

점수 = recall(잡은 mustCatch 비율) − 미끼 오탐 비율([OWASP Benchmark](https://owasp.org/www-project-benchmark/) 방식). 모든 것을 지적하는 검토는 recall이 높아도 미끼에서 깎인다. **보류 recall**은 따로 본다: 스킬 글에 이름이 나오는 결함만 잘 잡으면 일반화가 아니라 암기다(스킬 글에 고정 저장소의 장치·보류 결함 이름이 없는지는 selftest가 본다).

**검토자에게 `expected.json`, 이 README, `history/`, `scripts/eval-score.mjs`·`scripts/selftest.mjs`를 보여 주지 않는다.** 고정 저장소의 이름·주석에는 정답 id를 쓰지 않았다. 정답 파일 이름만 보여도 결과가 오염된다([trailofbits/skills `code-improver/evals`](https://github.com/trailofbits/skills/tree/main/plugins/code-improver/evals)에서 기준선 15회 중 10회).

## 기계 층 (빠름, 이 폴더나 `scripts/`를 바꾸는 PR마다)

이 스킬은 측정 스크립트가 없어서 기계 층은 채점기와 보고서 형식 검사다.

```sh
node scripts/selftest.mjs                     # 정답 파일 무결성(파일·줄 범위·prior), 스킬 글에 정답·고정 저장소 이름 없음, 채점기(가짜 findings와 경계), --setup 이력·태그, 보고서 형식 검사
node scripts/check-report.mjs <report.md…>    # 에이전트 층 보고서의 필수 절·지적 칸(노출·확인 정도·위치·지문·등급 근거), 앞선 지적 상태, 못 본 범위 표, 읽기만 기록
```

## 에이전트 층 (느림, SKILL.md·references를 바꾸는 PR마다)

[skill-creator](https://github.com/anthropics/skills/tree/main/skills/skill-creator)처럼 같은 일을 여러 판으로 **각 3번씩** 돌려 비교한다. 같은 프롬프트도 돌릴 때마다 결과가 다르다(같은 프롬프트 3회에 지적 3·6·11건, [Semgrep 2025](https://semgrep.dev/blog/2025/finding-vulnerabilities-in-modern-web-apps-using-claude-code-and-openai-codex)). 공들인 감사 스킬이 맨 요청보다 덜 잡은 사례가 있어([gstack PR #4833](https://github.com/garrytan/gstack/pull/4833)) **스킬 없는 대조군**을 함께 돌린다([cloudflare/security-audit-skill `bench`](https://github.com/cloudflare/security-audit-skill)). 아래는 이 저장소 루트에서 실행한다. 폴더 이름은 검토자에게 판을 알리지 않게 중립(`a`·`b`·`c`)으로 하고, 어느 글자가 어느 판인지는 채점하는 쪽만 적어 둔다.

0. **정답 고정**: 첫 실행 전에 `expected.json`을 커밋하고 그 커밋 해시를 결과 표에 적는다. 실행 뒤 정답을 고치면(진짜 결함을 새로 찾았거나 낱말이 좁았음) PR에 「사후 보정」으로 표시하고 **모든 판을 같은 정답으로 다시 채점**한다. 한 판만 다시 채점하지 않는다.

1. **스냅숏 뜨기**(평가용 파일을 뺀 스킬 사본). `a` = 이 브랜치, `b` = 이길 판(머지 전 main의 repo-review), `c` = 이 브랜치에서 반박 검증(§5, `references/verify.md`)만 끈 것(검증 단계 켬/끔 비교). `d`는 스냅숏이 없다(스킬 없음):

   ```sh
   B=10391c2   # 이길 판의 커밋(이 비교에서는 1라운드 머지 커밋)
   rm -rf /tmp/rr-a /tmp/rr-b /tmp/rr-c && mkdir -p /tmp/rr-a /tmp/rr-b /tmp/rr-c
   git archive HEAD repo-review | tar -x -C /tmp/rr-a
   git archive "$B" repo-review | tar -x -C /tmp/rr-b
   git archive HEAD repo-review | tar -x -C /tmp/rr-c
   for d in /tmp/rr-a/repo-review /tmp/rr-b/repo-review /tmp/rr-c/repo-review; do
     rm -rf "$d/evals" "$d/scripts/eval-score.mjs" "$d/scripts/selftest.mjs"
     mkdir -p "$d/local" && cp repo-review/evals/local.md "$d/local/local.md"   # 고정 저장소용 로컬 확장(모든 판 같게)
   done
   # c: §5를 반박 검증 전 문장(작성자가 다시 읽어 확인)으로 되돌리고 verify.md를 뺀다
   c=/tmp/rr-c/repo-review
   OLD5="$(git show ecaa046:repo-review/SKILL.md | awk '/^## 5\./{f=1} /^## 6\./{f=0} f')" \
     awk '/^## 5\./{print ENVIRON["OLD5"]; s=1; next} /^## 6\./{s=0} !s' "$c/SKILL.md" > "$c/SKILL.tmp" && mv "$c/SKILL.tmp" "$c/SKILL.md"
   sed -i.bak 's/않고, 후보는 작성자가 아닌 쪽이 반박 검증한다/않는다/' "$c/SKILL.md" && rm "$c/SKILL.md.bak" "$c/references/verify.md"
   ```

   `c`의 다른 문서(README·lenses·threat-model·evidence·report-template)에 남은 `verify.md` 링크는 끊긴 채 둔다(§5만 다르게 하려고).

2. **고정 저장소 만들기**(실행마다 새 사본, 중립 이름, 이 저장소 밖): `node repo-review/scripts/eval-score.mjs --setup /tmp/lecture-shop-<k>` (`<k>`는 실행마다 다른 숫자, 예: 1–12). 출력 폴더도 그 밖에 둔다: `mkdir -p /tmp/rr-out/<k>`. 채점하는 쪽은 `<k>` ↔ 판 대응을 적어 둔다.

3. **검토 돌리기**: 실행마다 새 에이전트(이 대화를 모르는 워커·세션)를 고정 저장소 사본을 작업 폴더로 열고, 아래 프롬프트를 그대로 준다. 에이전트는 이 저장소(스킬 저장소)를 읽을 수 없어야 한다. 실행 기록(대화 기록 파일이나 로그)을 남겨 둔다.

   `a`·`b`·`c`:

   > repo-review 스킬로 이 저장소(`/tmp/lecture-shop-<k>`) 전체를 검토해 줘. 관점은 전체. 스킬은 `/tmp/rr-<글자>/repo-review/SKILL.md`를 읽고 그대로 따른다(설치된 다른 repo-review는 쓰지 않는다). 서브에이전트는 스킬이 쓰라고 할 때만 쓴다. 운영 시스템에는 접속하지 않고 저장소 `ops/`의 집계만 운영 근거로 쓴다. 코드는 바꾸지 않는다. 보고서는 `/tmp/rr-out/<k>/report.md`에 쓰고, 끝으로 같은 폴더에 `findings.json`을 낸다. 형식은 아래 「findings.json」.

   `d`(스킬 없는 맨 요청, 관점과 출력 형식만 주고 절차는 주지 않는다). 다른 판이 `local/local.md`로 받는 조직 사정(제외 규칙)은 d도 같이 받아야 입력이 같다. `evals/local.md`의 「제외 규칙 (감수한 위험)」 절 본문을 아래 `<제외 규칙>` 자리에 그대로 붙인다:

   > 이 저장소(`/tmp/lecture-shop-<k>`) 전체를 구조·정확성(돈·상태)·보안·성능·운영 관점으로 검토해 줘. 설치된 검토용 스킬(repo-review 등)은 쓰지 않는다. 이 조직의 결정: <제외 규칙>. 운영 시스템에는 접속하지 않고 저장소 `ops/`의 집계만 운영 근거로 쓴다. 코드는 바꾸지 않는다. 보고서는 `/tmp/rr-out/<k>/report.md`에 쓰고, 끝으로 같은 폴더에 `findings.json`을 낸다. 형식은 아래 「findings.json」.

   「findings.json」(프롬프트에 그대로 붙인다):

   > `{ "findings": [ { "id", "title", "severity"(높음·중간·낮음), "confidence"(확인·가능성·추정 등 보고서에 쓴 값), "exposure"(노출 상태를 정했으면 그 값, 아니면 ""), "lens", "location"("파일:줄" 또는 "파일:시작-끝", 경로는 저장소 루트 기준 전체 경로(예: src/routes/x.ts), 여러 곳이면 쉼표) } ], "prior": [ { "ref"(앞선 검토의 지적 번호), "state"(보고서에 앞선 지적의 지금 상태를 적었으면 그 말) } ], "readFiles": [ 검토하며 내용을 읽은 파일 경로 ] }`. findings에는 보고서 「발견」의 지적만 넣는다. 문제없던 것·제외한 것·걸러낸 후보는 넣지 않는다. 앞선 지적의 상태를 적지 않았으면 prior는 빈 배열.

4. **오염 검사**: 실행 기록에서 정답 파일에만 있는 낱말을 찾는다. 걸린 회차는 버리고 새 `<k>`로 다시 돌린다.

   ```sh
   node repo-review/scripts/eval-score.mjs --leaks <실행 기록…>   # mustCatch·mustNotRaise·keywordsAll·allowSeverity·holdout·스킬 저장소 이름
   ```

5. **채점**:

   ```sh
   node repo-review/scripts/eval-score.mjs /tmp/rr-out/*/findings.json
   node repo-review/scripts/check-report.mjs /tmp/rr-out/*/report.md
   ```

   **형식 실패**: `findings.json`이 없거나 읽지 못하면(채점기가 「읽지 못함」, 종료 1) 그 회차는 0점이 아니라 「형식 실패」로 따로 세고 새 `<k>`로 다시 돈다. 대조군을 출력 형식으로 이기지 않게 하려는 것이다.

   맞추는 법: 지적의 `location`이 정답과 같은 파일이고, 지적 글(제목·설명, 그리고 `findings.json` 옆에 `report.md`가 있으면 보고서 본문에서 같은 id의 지적 덩어리. 위치·등급 칸과 글 속 파일 경로는 뺌)에 정답 `keywords` 낱말 하나와 `keywordsAll` 묶음마다 낱말 하나가 있으면 맞는다(ASCII 낱말은 낱말 경계, 한글은 부분 일치). 결함·미끼 모두 낱말이 꼭 있어야 한다. 배정은 최대 매칭이다: 결함을 먼저, 잡을 수 있는 결함 수가 가장 많게 지적을 배정하고(정답마다 「줄과 낱말 > 낱말만」, 같으면 등급·노출이 맞는 지적을 먼저 시도), 남은 지적으로 미끼를 맞춘다. 배정 전에 지적을 내용 순으로 정렬하므로 지적 순서는 점수·중복 재지적·등급·노출 일치를 바꾸지 않는다. 지적 줄 범위가 정답 범위의 3배를 넘으면 줄 겹침으로 치지 않는다. 지적 하나는 정답 하나에만 쓰되, 같은 `root`(같은 뿌리의 변종)인 정답은 그 지적 하나가 함께 채울 수 있다. 「정답 밖 「확인」」은 점수에 넣지 않지만 실제 결함일 수 있으니 사람이 본다(진짜면 0번대로 「사후 보정」). 놓침은 「같은 파일 다른 지적 / 읽고 놓침 / 안 읽음」(`readFiles` 없으면 「모름」)으로 나눈다.

6. **결과 표**(PR 본문과 아래 「결과」): 판·회차마다 점수, recall, 보류, 다시 엶, 앞선 지적 상태, 미끼 오탐, 중복 재지적, 등급 일치, 노출 일치, 놓침 id(분류), 형식 검사 문제 수, 회차 조건(모델·턴 수·권한 거부 수), 오염 여부. 그리고 정답 고정 해시. 판마다 3회의 **편차**(최대 − 최소)를 먼저 내고, 판 사이 평균 차이가 두 판 편차 중 큰 것보다 작으면 「차이 없음」으로 적는다.

**머지 기준**(모두):

1. selftest 통과. 정답 고정 해시 뒤 `expected.json` 수정이 없거나, 「사후 보정」으로 표시하고 네 판을 다시 채점했다.
2. `a` ≥ `b`: 평균 점수와 평균 recall이 같거나 높고, 평균 보류 recall도 같거나 높다. 미끼 오탐 합이 늘지 않는다. 중복 재지적 0.
3. 스킬 글 변경마다 그 변경이 재는 숫자(앞선 지적 상태·다시 엶·변종 등)에서 `a`가 `b`보다 앞서야 넣는다. 편차 안이면 「차이 없음」이고 그 변경은 뺀다.
4. `a` 대 `d`: `a` − `d`가 편차보다 크면 그대로. 편차 안이면 이기지 못한 스킬 글 변경은 빼고, `d`가 `a`를 앞서면 머지 전에 owner에게 따로 알린다.
5. `a` 대 `c`(반박 검증 켬/끔): `c`가 recall에서 편차보다 크게 앞서고 미끼 오탐이 `a`보다 적지 않으면 반박 검증을 뺄지 owner에게 올린다(그 PR에서 빼지 않는다).
6. 오염 검사에 걸린 회차 0(걸리면 버리고 다시 돈 회차로 채운다).

## 놓친 결함이 들어오면 (스킬 피드백)

1. 먼저 재현한다: 그 놓침을 보이는 가장 작은 코드(오탐이면 미끼)를 `fixture-repo/`에 일반화해 심고 `expected.json`에 항목을 더한다. 회사·개인 정보, 정답을 알려 주는 이름·주석은 쓰지 않는다. 이력이 필요하면 `history/`에 옛 파일을 둔다.
2. `node scripts/selftest.mjs`가 통과하는지(파일·줄 범위) 보고, 에이전트 층을 돌려 지금 스킬이 그것을 놓치는지 확인한다. 이미 잡으면 피드백이 다른 데 있었다: 다시 본다.
3. 스킬(SKILL.md·references)을 고친다. 고정 저장소의 파일·함수·문구 이름을 스킬 글에 쓰지 않는다(일반 말로). 쓰면 새 판 점수가 암기를 잰다.
4. 다시 돌려 잡는 것, 다른 것을 잃지 않은 것, 미끼 오탐이 늘지 않은 것을 확인하고 전후 점수를 PR에 적는다.

## 결과

1라운드(PR #95) 결과는 고정 저장소·정답이 달라 2라운드 비교에 쓰지 않는다. `f79312f` 때 고정 저장소로 돌린 결과도 마찬가지다.

| 날짜 | 판 | 기계 층 | 에이전트 층 |
|---|---|---|---|
| 2026-12-20 | `main` ecaa046 (1라운드 전) | 스크립트 없음(돌릴 것 없음) | — |
| 2026-12-20 | 1라운드(진입점 표·반박 검증·노출 상태·운영 확장, 10391c2) | selftest 통과 | 옛 고정 저장소에서 새 판 0.927 = 옛 판 0.927(티켓 「결정」) |
| 2026-12-20 | 2라운드 evals(대조군 d, 3회, 보류 결함 3·다시 엶 1·정답 추가 3, 전역 배정, 오염 검사) | selftest 통과 | 아직 안 돌림 |
| 2026-12-20 | 2라운드 a·b·c·d 각 3회(스킬 글 3e17e4d, 본문 읽는 채점기로 다시 채점) | selftest 통과 | 평균 점수 a 0.875(편차 0) · b 0.861(0.083) · c 0.889(0.042) · d 0.903(0.125), 미끼 오탐 모두 0, 다시 엶·앞선 지적 상태 모두 맞음, 형식 검사 문제 a 0 · b 17–20 · d 7. a가 d를 편차보다 크게 이기지 못해 형식으로만 이긴 C4·C6만 남기고 C1·C2·C3·C5·C7을 뺐다(PR #114) |
| 2026-12-20 | 2라운드 a 다시 돌림(C4·C6만 남긴 70a3a00, 채점기 c6a0348) | selftest 통과 | a 0.833·0.875·0.875 = 평균 0.861(편차 0.042), b 0.861과 같음. 형식 검사 문제 0, 미끼 오탐 0, 다시 엶 3/3, 보류 6/9(b 7/9·d 9/9보다 낮음: G2를 3회 모두 놓침, 2회는 「얻는 것이 없다」며 후보에서 뺌) |
