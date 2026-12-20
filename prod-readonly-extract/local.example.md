# prod-readonly-extract 로컬 확장 (예시)

`local/local.md`로 복사해 값을 바꾼다. 아래는 가상의 예시다. 비밀번호·토큰은 여기에도 적지 않는다(비밀 관리 도구에서 읽는 명령만).

## 접속

- 읽기용(모든 조회): `ssh -L 3307:db.internal:3306 bastion` 뒤 `mysql -h 127.0.0.1 -P 3307 -u readonly -p"$(secret-tool get db-readonly)" app -B < read.sql`
- 적용용(6절 「적용」 지시 뒤에만): `mysql --disable-reconnect -h 127.0.0.1 -P 3307 -u writer -p"$(secret-tool get db-writer)" app < apply.sql` (`--force`·대화형 붙여넣기 금지)
- 계정 확인(3절)에서 읽기용 계정에 쓰기·관리 권한(INSERT·UPDATE·DELETE·CREATE·ALTER·DROP·ALL PRIVILEGES·SUPER·GRANT OPTION 등)이 보이면 멈춘다. `USAGE`·`SHOW VIEW`·`PROCESS`만 있으면 그대로 간다.
- DB 저장 시간대: UTC, 요청 시간대: KST
- 문자셋: 읽기 파일 첫 줄에 늘 `SET NAMES utf8mb4`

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

- 매출 = 결제 완료 − 환불, 테스트 계정(`is_test = 1`) 제외
