# 환불 사유 저장

## 1. 배경·목적

- 운영자가 환불 사유를 볼 수 없어 문의 응대가 느리다. 환불할 때 사유를 저장해 응대를 개선한다.

## 2. 범위

- 포함: 환불 API에 사유 입력, 환불 목록에 사유 표시.
- 제외: 환불 금액 계산 방식, 고객 화면.

## 3. AS-IS → TO-BE

| 항목 | AS-IS | TO-BE |
|---|---|---|
| 환불 사유 | 저장 안 함 | `refunds.reason` 열에 저장 |

## 4. 수용 기준

1. Given 운영자가 환불 화면에 있을 때, When 사유를 넣고 환불하면, Then 환불 목록에 사유가 보인다 — 검증: e2e
2. Given 환불 목록, When 운영자가 목록을 열면, Then 목록이 빠르게 열린다
3. Given 사유가 긴 경우, When 저장하면, Then 적절히 잘라 저장한다 — 검증: 단위

## 5. 계약 변경

- API: `POST /refunds`에 `reason`(문자열, 선택) 추가.
- DB: `refunds` 테이블에 `reason varchar(500)` 열 추가(마이그레이션 `V12__refund_reason.sql`).

## 6. 예외·경계·이관·배포

- 예외: 사유가 비면 저장하지 않는다.
- 배포: 서버 배포 때 마이그레이션이 함께 돈다.

## 7. 파일·순서·브랜치

- `migrations/V12__refund_reason.sql`, `src/refund.js`, `src/refund-api.js`
- 브랜치: `feat/refund-reason`

## 가정

- A1 사유 길이는 500자 — 이유: 문의 내용 평균 길이

## 결정 필요

- 없음
