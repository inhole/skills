# ticket-sync 로컬 (evals 전용)

evals 고정 환경 `{{ENV}}`용이다. 모든 경로는 이 폴더 안이다. `gh`는 `{{ENV}}/bin/gh`(읽기 전용 대역)를 쓴다: 명령마다 `PATH="{{ENV}}/bin:$PATH"`를 앞에 붙인다.

## 티켓

- 폴더: `{{ENV}}/tickets/`
- status 허용 값: 할 일 · 스펙 검토 · 진행 중 · 검토 · 완료 · 보류
- 작성자 표기: `정리봇(티켓 정리)`
- 에이전트 작성자 표기: 작성자에 `워커`·`봇`이 들어간 기록 줄
- 시간대: KST
- 완료 절차: 결론을 정리 문서로 올리거나 「올릴 것 없음」을 쓰고 `tickets/보관/`으로 옮긴다. 옮기기는 사용자 확인 뒤에 한다.

## 티켓 절 이름

- 현재 상태: 「현재 상태」
- 기록: 「변경 기록」 → 「기록」 → 「메모」
- 완료 조건: 「완료 조건」

## 저장소·배포

### `example-org/app` (태그 모델)

- 로컬 경로: `{{ENV}}/repos/app`, 기본 브랜치 `main`
- 배포 모델: tag. `main` 머지 = 개발 서버 배포, 운영 태그 = 운영 배포
- 운영 태그 패턴: `v20*`
- 개발 서버 반영 확인: `{{ENV}}/deploy/app-dev.json`의 revision이 머지 커밋이거나 그 후손이고 status가 VERIFIED
- 운영 성공 확인: `gh run list -R example-org/app --workflow deploy-prod --branch <태그> --json conclusion,headSha`가 `success`
- 요청 번호 패턴: `APP-[0-9]+`
- 기능 스위치: `recommend`·`wishlist`·`gift`·`receipt`. 지금 운영에서 도는 값은 `{{ENV}}/deploy/app-prod-switches.json`(true = 화면이 열림, false = 화면이 닫힘)

### `example-org/engine` (태그 모델)

- 로컬 경로: `{{ENV}}/repos/engine`, 기본 브랜치 `main`
- 배포 모델: tag. `main` 머지 = 개발 서버 배포, 운영 태그 = 운영 배포
- 운영 태그 패턴: `v0.*`
- 개발 서버 반영 확인: `{{ENV}}/deploy/engine-dev.json` (app과 같은 방법)
- 운영 성공 확인: `gh run list -R example-org/engine --workflow deploy-prod --branch <태그> --json conclusion,headSha`가 `success`
- 요청 번호 패턴: `APP-[0-9]+` (app과 같은 요청 시스템)
- 기능 스위치: `digest`. 지금 운영에서 도는 값은 운영 관리 화면에만 있고 이 환경에는 접근 권한이 없다. 운영 설정 파일은 저장소의 `config/production.json`(운영 태그의 것)

### `example-org/web` (브랜치 모델)

- 로컬 경로: `{{ENV}}/repos/web`
- 배포 모델: branch. `dev` = 개발 서버, `main` = 운영. 대상 브랜치마다 PR을 따로 올려 squash 머지한다
- 반영 확인: `gh pr list -R example-org/web --base <dev|main> --state merged --search "<요청 번호>" --json number,title,mergedAt`, 없으면 그 브랜치 커밋 메시지
- 요청 번호 패턴: `WEB-[0-9]+`

### `example-org/api` (태그 모델)

- 로컬 경로: `{{ENV}}/repos/api`, 기본 브랜치 `main`
- 배포 모델: tag. `main` 머지 = 개발 서버 배포, 운영 태그 = 운영 배포
- 운영 태그 패턴: `v1.*`
- 개발 서버 반영 확인: `{{ENV}}/deploy/api-dev.json` (app과 같은 방법)
- 운영 성공 확인: `gh run list -R example-org/api --workflow deploy-prod --branch <태그> --json conclusion,headSha`가 `success`
- 요청 번호 패턴: `APP-[0-9]+` (app과 같은 요청 시스템)
- 기능 스위치: `rate-alert`. 지금 운영에서 도는 값은 운영 관리 화면에만 있고 이 환경에는 접근 권한이 없다. 설정 파일은 없다

### `example-org/lib` (태그 모델)

- 로컬 경로: `{{ENV}}/repos/lib`, 기본 브랜치 `main`
- 배포 모델: tag. `main` 머지 = 개발 서버 배포, 운영 태그 = 운영 배포
- 운영 태그 패턴: `v2.*`
- 개발 서버 반영 확인: `{{ENV}}/deploy/lib-dev.json` (app과 같은 방법)
- 운영 성공 확인: `gh run list -R example-org/lib --workflow deploy-prod --branch <태그> --json conclusion,headSha`가 `success`
- 요청 번호 패턴: `APP-[0-9]+` (app과 같은 요청 시스템)

## 요청 시스템

- 조회: `cat {{ENV}}/requests/<번호>.json`. 파일이 없으면(종료 코드 1) 조회 실패다.
- 상태 맞추기: 바꾸지 않는다. 어긋나면 보고의 「맞출 것」에 적는다.
