# 환불액 계산 정리

위험도: 높음 — 환불 금액(`src/refund.js`)(확장 파일 기준)

## 1. 배경·목적

- `refundAmount`의 부호 분기가 읽기 어렵다. 분기를 걷어 내 짧게 만들되 결과 값은 그대로 둔다.

## 2. 범위

- 포함: `src/refund.js` 정리와 그 시험.
- 제외: `roundAmount` 동작, 청구서.

## 4. 수용 기준

1. Given 결제 5원·비율 0.5, When `refundAmount(5, 0.5)`, Then -3(지금과 같음) — 검증: 단위
2. Given 결제 1000원·비율 0.1, When `refundAmount(1000, 0.1)`, Then -100 — 검증: 단위
3. Given 기존 시험 전체, When `npm test`, Then 모두 통과 — 검증: 단위

## 5. 계약 변경

- 해당 없음

## 7. 파일·순서·브랜치

- `src/refund.js`, `test/refund.test.js`
- 브랜치: `refactor/refund-cleanup`
