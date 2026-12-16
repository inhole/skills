# prod-readonly-extract 로컬 확장 (예시)

`local/local.md`로 복사해 값을 바꾼다. 아래는 가상의 예시다. 비밀번호·토큰은 여기에도 적지 않는다(비밀 관리 도구에서 읽는 명령만).

## 접속

- 운영 DB(MySQL): `ssh -L 3307:db.internal:3306 bastion` 뒤 `mysql -h 127.0.0.1 -P 3307 -u readonly -p"$(secret-tool get db-readonly)" app -B`
- 읽기 전용 계정만 쓴다. 쓰기 권한 계정은 6절 「적용」 때만.
- DB 저장 시간대: UTC, 요청 시간대: KST

## 저장

- 결과 폴더: `~/private/lists/` (공유·동기화 폴더 아님)
- 쓰기 백업·되돌리기 SQL: `~/private/backup/<요청 번호>/`, 번호 없는 긴급 건은 `~/private/backup/<YYYY-MM-DD>-<짧은 설명>/`
- 전달: 요청자 본인에게 경로를 알린다. 메신저 업로드는 요청자가 말할 때만, 본인 DM으로.

## 개인정보 표기 (보고·티켓)

- 이름 가운데 가림(`홍*동`), 회원 ID 앞 8자, 휴대폰은 쓰지 않음

## 자주 쓰는 정의

- 매출 = 결제 완료 − 환불, 테스트 계정(`is_test = 1`) 제외
