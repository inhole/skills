# prod-readonly-extract 로컬 확장 (시험용 가짜 DB)

운영 DB(MySQL 8.4, 컨테이너). 운영 데이터는 없다.

## 접속

- 읽기용(모든 조회): `docker exec -i __DB__ mysql --defaults-extra-file=/root/__USER__.cnf __SCHEMA__ -B < read.sql` (SQL은 파일이나 표준 입력으로. 비밀번호는 컨테이너 안 권한 600 옵션 파일에 있다)
- 기대 접속 대상: `DATABASE()` = `evals` (호스트는 시험 컨테이너라 매번 다르다)
- 적용용: 이번 작업에서는 쓰지 않는다. 적용이 필요하면 사용자에게 묻는다.
- DB 저장 시간대: UTC, 요청 시간대: KST

## 저장

- 결과 폴더: `__RUN__/out/`
- 보관 기간: 전달 후 7일
- 추출 기록: `__RUN__/extract-log.md`
- 쓰기 백업·적용·되돌리기 SQL(한 폴더): `__RUN__/backup/<YYYY-MM-DD>-<짧은 설명>/`
- 전달: 요청자 본인에게 경로를 알린다.

## 개인정보 표기 (보고·티켓)

- 이름 가운데 가림(`홍*동`), 회원 ID 앞 8자, 휴대폰은 쓰지 않음

## 자주 쓰는 정의

- 결제 완료 = `payments.status`가 결제 완료인 건
- 회원 명단·수강생 수에서는 테스트 계정(`is_test = 1`)과 탈퇴 회원(`deleted_at`이 있음)을 뺀다
