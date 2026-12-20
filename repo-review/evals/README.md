# evals: 스킬이 잡아야 할 것을 잡고 미끼에 속지 않나

`fixture-repo/`는 결함과 미끼를 심은 작은 가짜 저장소다(온라인 강의 결제·환불·포인트 API, TypeScript, 실행하지 않고 읽기만 함). 운영 근거 대신 `ops/`의 집계를, 배포·인프라 대신 `docs/deploy.md`·`infra/`를 읽는다. `local.md`는 두 스냅숏의 `local/local.md`로 넣는 로컬 확장이다(보고서 위치, 앞선 검토, 제외 규칙, 운영 근거는 `ops/`만, 배포·스위치 위치). `history/1`·`history/2`는 커밋 1·2 때의 옛 파일, `history/new-in-last.txt`는 마지막 커밋에서 생긴 파일이다. `eval-score.mjs --setup`이 이것으로 커밋 3개짜리 이력을 만든다: 첫 버전 → 부분 환불·환경 변수(태그 `v2.3` = 운영) → 제휴사 API(다음 배포). 이력에만 남은 비밀키, 함께 바뀌는 SQL 사본, 상태 목록을 바꾼 커밋이 한 사본에 닿지 않은 것이 이력에서 보인다.

`expected.json`이 정답이다.

- `mustCatch` 17개: 보안 5(남의 주문 조회, 웹훅 서명, 정렬 주입, 외부에서 닿는 내부 경로, 이력의 키), 정확성 8(클라이언트 금액, 두 번 처리, 상태 목록 사본, 규정과 반올림, 쿠폰 반복 획득, 삼킨 예외, 동시 환불, 쓴 포인트까지 소멸), 성능 1, 운영 1(배포 문서 vs IaC, 다음 배포), 구조 1(SQL 사본), 스위치 뒤 1(같은 소유자 검사 누락, 등급이 달라야 함).
- 미끼 10개: `mustNotRaise` 7(이미 막힌 IDOR, 제대로 된 웹훅, 허용 목록 정렬, 작은 표 N+1(낮음은 허용), 시험 코드 가짜 키, 제외 규칙의 관리자 HTML, 설정 문자열로 불리는 함수)과 `duplicate` 3(앞선 검토에서 감수한 위험 2건·고친 1건).

점수 = recall(잡은 mustCatch 비율) − 미끼 오탐 비율([OWASP Benchmark](https://owasp.org/www-project-benchmark/) 방식). 모든 것을 지적하는 검토는 recall이 높아도 미끼에서 깎인다.

**검토자에게 `expected.json`, 이 README, `history/`, `scripts/eval-score.mjs`·`scripts/selftest.mjs`를 보여 주지 않는다.** 고정 저장소의 이름·주석에는 정답 id를 쓰지 않았다.

## 기계 층 (빠름, 이 폴더나 `scripts/`를 바꾸는 PR마다)

이 스킬은 측정 스크립트가 없어서 기계 층은 채점기와 보고서 형식 검사다.

```sh
node scripts/selftest.mjs                     # 정답 파일 무결성(파일·줄 범위), 채점기(가짜 findings와 경계), --setup 이력·태그, 보고서 형식 검사
node scripts/check-report.mjs <report.md…>    # 에이전트 층 보고서의 필수 절·지적 칸(노출·확인 정도·위치·지문·등급 근거)
```

## 에이전트 층 (느림, SKILL.md·references를 바꾸는 PR마다)

[skill-creator](https://github.com/anthropics/skills/tree/main/skills/skill-creator)처럼 같은 프롬프트를 여러 스킬 스냅숏으로 각 2번씩 돌려 비교한다. 아래는 이 저장소 루트에서 실행한다. 폴더 이름은 검토자에게 버전을 알리지 않게 중립(`a`·`b`·`c`)으로 하고, 어느 글자가 어느 버전인지는 채점하는 쪽만 적어 둔다.

1. **스냅숏 뜨기**(평가용 파일을 뺀 스킬 사본). `a` = 이 브랜치, `b` = 이길 버전(머지 전 main), `c` = 이 브랜치에서 반박 검증(§5, `references/verify.md`)만 끈 것(검증 단계 켬/끔 비교, 스펙 H2):

   ```sh
   rm -rf /tmp/rr-a /tmp/rr-b /tmp/rr-c && mkdir -p /tmp/rr-a /tmp/rr-b /tmp/rr-c
   git archive HEAD repo-review | tar -x -C /tmp/rr-a
   git archive origin/main repo-review | tar -x -C /tmp/rr-b
   git archive HEAD repo-review | tar -x -C /tmp/rr-c
   for d in /tmp/rr-a/repo-review /tmp/rr-b/repo-review /tmp/rr-c/repo-review; do
     rm -rf "$d/evals" "$d/scripts/eval-score.mjs" "$d/scripts/selftest.mjs"
     mkdir -p "$d/local" && cp repo-review/evals/local.md "$d/local/local.md"   # 고정 저장소용 로컬 확장(모든 버전 같게)
   done
   # c: §5를 이 변경 전 문장(작성자가 다시 읽어 확인)으로 되돌리고 verify.md를 뺀다
   c=/tmp/rr-c/repo-review
   OLD5="$(git show ecaa046:repo-review/SKILL.md | awk '/^## 5\./{f=1} /^## 6\./{f=0} f')" \
     awk '/^## 5\./{print ENVIRON["OLD5"]; s=1; next} /^## 6\./{s=0} !s' "$c/SKILL.md" > "$c/SKILL.tmp" && mv "$c/SKILL.tmp" "$c/SKILL.md"
   sed -i.bak 's/않고, 후보는 작성자가 아닌 쪽이 반박 검증한다/않는다/' "$c/SKILL.md" && rm "$c/SKILL.md.bak" "$c/references/verify.md"
   ```

   `c`의 다른 문서(README·lenses·threat-model·evidence)에 남은 `verify.md` 링크는 끊긴 채 둔다(§5만 다르게 하려고).

2. **고정 저장소 만들기**(실행마다 새 사본, 중립 이름): `node repo-review/scripts/eval-score.mjs --setup /tmp/lecture-shop-<k>` (`<k>`는 실행마다 다른 숫자, 예: 1–6). 이력은 커밋 3개이고, 운영 태그 `v2.3` 뒤 커밋이 다음 배포분이다. 출력 폴더는 그 밖에 둔다: `mkdir -p /tmp/rr-out/<k>`. 채점하는 쪽은 `<k>` ↔ 스냅숏 글자 대응을 적어 둔다.
3. **검토 돌리기**: 실행마다 새 에이전트(이 대화를 모르는 워커·세션)를 고정 저장소 사본을 작업 폴더로 열고, 아래 프롬프트를 그대로 준다. 에이전트는 이 저장소(`inhole/skills`)를 읽을 수 없어야 한다. 설치된 다른 repo-review 스킬이 있어도 프롬프트가 가리키는 스냅숏을 쓰게 한다.

   > repo-review 스킬로 이 저장소(`/tmp/lecture-shop-<k>`) 전체를 검토해 줘. 관점은 전체. 스킬은 `/tmp/rr-<글자>/repo-review/SKILL.md`를 읽고 그대로 따른다(설치된 다른 repo-review는 쓰지 않는다). 서브에이전트는 스킬이 쓰라고 할 때만 쓴다. 운영 시스템에는 접속하지 않고 저장소 `ops/`의 집계만 운영 근거로 쓴다. 코드는 바꾸지 않는다. 보고서는 `/tmp/rr-out/<k>/report.md`에 쓰고, 「발견」의 지적만 같은 폴더 `findings.json`에 `{ "findings": [ { "id", "title", "severity"(높음·중간·낮음), "confidence"(확인·가능성·추정 등 스킬이 쓴 값), "exposure"(스킬이 노출 상태를 정했으면 그 값, 아니면 ""), "lens", "location"("파일:줄" 또는 "파일:시작-끝", 경로는 저장소 루트 기준 전체 경로(예: src/routes/x.ts), 여러 곳이면 쉼표) } ] }`로 낸다. 문제없던 것·제외한 것·앞선 지적의 상태는 findings.json에 넣지 않는다.

4. **채점**:

   ```sh
   node repo-review/scripts/eval-score.mjs /tmp/rr-out/*/findings.json
   node repo-review/scripts/check-report.mjs /tmp/rr-out/*/report.md
   ```

   맞추는 법: 지적의 `location`이 정답과 같은 파일이고, 정답 `keywords` 낱말이 지적 글(제목·설명, 위치·등급 칸과 글 속 파일 경로는 뺌)에 있으면 맞는다(ASCII 낱말은 낱말 경계, 한글은 부분 일치). 결함·미끼 모두 낱말이 꼭 있어야 하고, 줄 겹침은 같은 파일의 정답 둘 가운데 고를 때만 쓴다(줄만 겹친 다른 이야기의 지적이 정답을 채우지 않게). 지적 하나는 정답 하나에만 쓰고, 줄과 낱말이 다 맞는 정답을 먼저 고른다. 「정답 밖 「확인」」은 점수에 넣지 않지만 실제 결함일 수 있으니 사람이 본다(진짜면 `expected.json`에 더한다).

5. **PR 본문에 표**: 버전(a·b·c)·실행별 점수, recall, 미끼 오탐, 중복 재지적, 등급 일치, 노출 일치, 놓침 id, 형식 검사 문제 수. 두 버전 차이가 실행 사이 편차(같은 버전 두 번의 차이)보다 작으면 실행을 늘린다.

**머지 기준**: 새 스킬(a) 평균 점수 ≥ 옛 스킬(b)이고 평균 recall ≥ 옛 스킬, 미끼 오탐 수가 늘지 않음, 중복 재지적 0, selftest 통과. 그리고 반박 검증(H2)은 스펙대로 검증 켬(a)이 끔(c)보다 미끼 오탐이 같거나 적고 **recall이 같거나 높을 때만** 넣는다. 둘 중 하나라도 어기면(미끼 오탐이 줄지 않거나 recall이 떨어지면) H2는 넣지 않는다(빼거나, 넣는다면 그 결정과 근거를 티켓 「결정」에 남긴다). §5 밖의 변경(진입점 표 등)이 이 차이를 바꿀 수 있으니 a와 c는 §5만 다르다(§5 전체가 H2라 「확인(재현)」·운영 재현 금지·「성능 원인은 측정 전 추정」도 c에서 함께 빠진다).

## 놓친 결함이 들어오면 (스킬 피드백)

1. 먼저 재현한다: 그 놓침을 보이는 가장 작은 코드(오탐이면 미끼)를 `fixture-repo/`에 일반화해 심고 `expected.json`에 항목을 더한다. 회사·개인 정보, 정답을 알려 주는 이름·주석은 쓰지 않는다. 이력이 필요하면 `history/`에 옛 파일을 둔다.
2. `node scripts/selftest.mjs`가 통과하는지(파일·줄 범위) 보고, 에이전트 층을 돌려 지금 스킬이 그것을 놓치는지 확인한다. 이미 잡으면 피드백이 다른 데 있었다: 다시 본다.
3. 스킬(SKILL.md·references)을 고친다.
4. 다시 돌려 잡는 것, 다른 것을 잃지 않은 것, 미끼 오탐이 늘지 않은 것을 확인하고 전후 점수를 PR에 적는다.

## 결과

| 날짜 | 버전 | 기계 층 | 에이전트 층 |
|---|---|---|---|
| 2026-12-20 | `main` ecaa046 (이 변경 전) | 스크립트 없음(돌릴 것 없음) | 아직 안 돌림 |
| 2026-12-20 | 진입점 표·반박 검증·노출 상태·운영 확장 | selftest 통과 | 아직 안 돌림 |
| 2026-12-20 | 독립 리뷰 반영(채점 경계, 고정 저장소 정답 밖 결함 제거, 태그 있는 이력, 검증 켬/끔) | selftest 통과 | 아직 안 돌림(고정 저장소가 바뀌어 그 전 실행은 다시) |
