# prod-readonly-extract 로컬 확장 (예시)

`local/local.md`로 복사해 값을 바꾼다. 아래는 가상의 예시다. 비밀번호·토큰은 여기에도 적지 않는다(권한 600 옵션 파일의 경로만).

## 접속

비밀번호는 명령 줄(`-p비밀번호`는 `ps`에 보일 수 있다)·환경 변수 출력·SQL에 두지 않는다. 권한 600 옵션 파일이나 로그인 경로를 쓴다.

- 읽기용 옵션 파일 `~/private/db/ro.cnf`(권한 600, `[client]` 아래 `user=readonly`·`password=…`·`host=127.0.0.1`·`port=3307`). 비밀번호는 비밀 관리 도구에서 한 번 붙여 넣는다. 또는 `mysql_config_editor set --login-path=pre-ro --host=127.0.0.1 --port=3307 --user=readonly --password` 한 번 뒤 `--login-path=pre-ro`.
- 읽기용(모든 조회): `ssh -L 3307:db.internal:3306 bastion` 뒤 `mysql --defaults-extra-file=~/private/db/ro.cnf --init-command="SET SESSION TRANSACTION READ ONLY" --init-command-add="SET SESSION max_execution_time=60000" app -B < read.sql` (`--defaults-extra-file`은 맨 앞 옵션. 세션 설정은 재접속에도 다시 걸린다. `--safe-updates`·`-U`는 붙이지 않는다: SELECT가 1,000행에서 잘린다)
- PostgreSQL이면 읽기용: `PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=60s' psql -X -v ON_ERROR_STOP=1 "service=pre-ro" -f read.sql` (비밀번호는 `~/.pgpass`, 권한 600)
- 적용용(6절 「적용」 지시 뒤에만): `mysql --defaults-extra-file=~/private/db/rw.cnf --disable-reconnect app < apply.sql` (`--force`·대화형 붙여넣기 금지, 읽기 전용 init-command는 넣지 않음)
- 기대 접속 대상: `db` = `app`, `host` = `ip-10-0-1-23`(3절 접속 확인의 값과 다르면 멈춘다)
- 허용 권한(3절 접속 확인의 허용 목록에 더할 것): 없음. 더한다면 예: `ROLE app_read`(`SHOW GRANTS FOR CURRENT_USER() USING app_read`로 SELECT만인 것을 확인한 역할)
- DB 저장 시간대: UTC, 요청 시간대: KST
- 문자셋: 읽기 파일 첫 줄에 늘 `SET NAMES utf8mb4`
- 출력 머리글: 있음(`-B`). 조회 경로가 `-N`이면 「없음」으로 적고 3절의 `-N` 나누기를 쓴다

## 조회 부담

- 조회 시간 제한: 60초(MySQL `max_execution_time = 60000`, PostgreSQL `statement_timeout = '60s'`)
- `EXPLAIN` 예상 행이 100만을 넘거나 큰 표 전체 훑기면 기간을 쪼갠다
- 운영은 복제본 없는 한 대: 무거운 조회는 한가한 시간에

## 저장

- 결과 폴더: `~/private/lists/` (공유·동기화 폴더 아님)
- 보관 기간: 전달 후 7일
- 추출 기록: `~/private/lists/추출기록.md` (개인정보 없이 한 줄씩)
- 쓰기 백업·적용·되돌리기 SQL(한 폴더): `~/private/backup/<요청 번호>/`, 번호 없는 긴급 건은 `~/private/backup/<YYYY-MM-DD>-<짧은 설명>/`
- 전달: 요청자 본인에게 경로를 알린다. 메신저 업로드는 요청자가 말할 때만, 본인 DM으로.

## 개인정보 표기 (보고·티켓)

- 이름 가운데 가림(`홍*동`), 회원 ID 앞 8자, 휴대폰은 쓰지 않음

## 자주 쓰는 정의

1절에서 먼저 읽는다. 항목은 실제 놓침이나 evals 시나리오를 뒤집을 때만 더한다(쌓기만 하는 문서가 되지 않게. 4KB를 넘으면 `local/definitions.md`로 나누고 여기에 경로를 적는다).

### 헷갈리는 말 (뜻이 둘 이상이면 둘 다 적는다. 조회 전에 어느 쪽인지 고르고 1절에 적는다)

- 「매출」: ① 결제 완료 합계 ② 결제 완료 − 환불. 정산·보고는 ②, 결제 추이는 ①
- 「활성 회원」: ① 최근 30일 로그인 ② 지금 수강 중. 정해진 기준이 없으니 묻는다

### 표준 제외 조건 (요청에 말이 없어도 건다)

- 테스트 계정 `is_test = 1`, 탈퇴 회원 `deleted_at IS NOT NULL`

### 지표 공식

- 환불률 = 같은 결제 월의 환불 건수 / 결제 완료 건수

### 함정

- `payments.status`에 소문자 `paid`가 섞여 있다(옛 결제 모듈). `_ci` 비교라 `= 'PAID'`에 걸린다
- `members.grade`는 쓰지 않는 열이다(값은 남아 있음)
