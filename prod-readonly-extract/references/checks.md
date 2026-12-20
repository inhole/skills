# 검산 SQL 틀

SKILL.md 2·4절에서 쓴다. 3절과 같은 형식의 별도 읽기 전용 파일(접속 확인 뒤, `SET NAMES`·시간 제한·READ ONLY·ROLLBACK)로 돌린다. 3절 추출 파일에 넣으면 결과 묶음이 늘어 `head`/`tail` 나누기가 깨진다. 결과는 「조건」 시트 검산 칸에 한 줄씩 적는다(개인정보 값 없이 건수만). 틀은 MySQL 기준이고, PostgreSQL에서 다른 곳만 따로 적었다. 생각은 dbt의 `accepted_values`·`unique`·`not_null` 시험에서 빌렸다.

## ① 조건 열 값 분포 (거르기 전에)

```sql
SELECT status, status COLLATE utf8mb4_bin = 'PAID' AS 정확히_같음, COUNT(*) AS 건수
FROM payments
WHERE paid_at >= :시작_UTC AND paid_at < :끝_UTC   -- 상태 조건은 빼고 기간만
GROUP BY status, 정확히_같음
ORDER BY 건수 DESC;
```

- 철자 변형(`paid`, 뒤 공백), 처음 보는 상태 값(`PARTIAL_REFUND`)이 있으면 넣을지 빼지 「정할 것」에 올린다.
- MySQL 기본 collation(`utf8mb4_0900_ai_ci`)은 대소문자를 무시해 `status = 'PAID'`가 `paid`도 잡는다. `정확히_같음`이 0인 줄이 그것이다. PostgreSQL은 대소문자를 구분하므로 `COLLATE` 없이 그대로 비교한다.
- 테스트·탈퇴 플래그도 같은 방식으로 본다: `SELECT is_test, deleted_at IS NULL, COUNT(*) … GROUP BY 1, 2`.

## ② 키 중복·NULL (조인 중복)

```sql
SELECT COUNT(*) AS 행, COUNT(DISTINCT m.id) AS 사람, SUM(m.id IS NULL) AS 키_없음
FROM (<명단 쿼리, ORDER BY 없이>) AS m;
```

- `행 ≠ 사람`이면 1:N 조인으로 같은 사람이 여러 줄이다. 「사람당 한 줄」이 목적이면 `GROUP BY 키`로 묶고, 「건마다 한 줄」이 목적이면 그대로 두되 보고에 사람 수를 따로 적는다.
- PostgreSQL은 `SUM(m.id IS NULL)` 대신 `COUNT(*) FILTER (WHERE m.id IS NULL)`.

## ③ 기간 경계 ±1시간 (시간대 변환)

DB가 UTC로 저장하고 요청이 KST면, 경계는 KST 자정 = UTC 전날 15:00이다. 경계 앞뒤 한 시간의 행 수를 보고 변환이 맞았는지 본다.

```sql
SELECT CASE WHEN paid_at < :시작_UTC THEN '시작 전 1시간' ELSE '시작 후 1시간' END AS 구간, COUNT(*)
FROM payments WHERE paid_at >= :시작_UTC - INTERVAL 1 HOUR AND paid_at < :시작_UTC + INTERVAL 1 HOUR GROUP BY 1
UNION ALL
SELECT CASE WHEN paid_at < :끝_UTC THEN '끝 전 1시간' ELSE '끝 후 1시간' END, COUNT(*)
FROM payments WHERE paid_at >= :끝_UTC - INTERVAL 1 HOUR AND paid_at < :끝_UTC + INTERVAL 1 HOUR GROUP BY 1;
```

- 「시작 후」·「끝 전」 행은 명단에 있어야 하고 「시작 전」·「끝 후」 행은 없어야 한다. 표본 한두 건의 키로 명단 포함 여부를 확인한다.
- 날짜만 비교하는 조건(`DATE(paid_at) BETWEEN …`)은 시간대 변환을 빼먹기 쉽다. 경계는 늘 `>= 시작 AND < 끝`(끝은 다음 날 0시)으로 쓴다.
- PostgreSQL은 `INTERVAL '1 hour'`이고, 값에 형을 붙인다(`TIMESTAMP '2026-10-31 15:00:00' - INTERVAL '1 hour'`). 형 없는 문자열 - interval은 `invalid input syntax for type interval` 오류다.

`:시작_UTC`·`:끝_UTC`는 자리 표시다. 실제 파일에는 값을 넣는다(예: 2026년 11월 KST → `'2026-10-31 15:00:00'`, `'2026-11-30 15:00:00'`).
