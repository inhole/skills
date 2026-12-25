# 음수 금액 반올림

한눈에: 할인 줄 -2.5원이 -2원으로 계산된다. README 규칙대로 0에서 먼 쪽(-3원)으로 반올림한다.
위험도: 높음 — 근거: 금액 계산(`src/money.js`)이 바뀜
지금 동작: `roundAmount`는 `Math.round`라 음수 .5를 0 쪽으로 반올림한다. 호출처는 `src/invoice.js`와 `src/refund.js`이고, `src/refund.js`는 부호를 떼고 불러 이미 맞게 나온다.

## 2. 범위

- 포함: `roundAmount`의 음수 처리.
- 제외: `src/refund.js` 정리, `formatAmount` 모양.

## 4. 수용 기준

1. Given 금액 -2.5, When `roundAmount(-2.5)`, Then -3 — 검증: 단위
2. Given 2.5와 -2.4, When `roundAmount`를 각각 부르면, Then 3과 -2 — 검증: 단위
3. Given 1개에 -2.5원인 할인 줄 하나, When `invoiceTotal`을 부르면, Then -3 — 검증: 단위
4. Given 결제 5원·비율 0.5, When `refundAmount(5, 0.5)`, Then 지금과 같은 -3 — 검증: 단위

## 5. 계약 변경

- 해당 없음

## 6. 예외·경계·이관·배포

- 이미 저장된 합계는 없다(부를 때마다 계산). 되돌리기는 커밋 되돌리기.

## 7. 파일·순서·브랜치

- `src/money.js`, `test/money.test.js`
- 브랜치: `fix/negative-rounding`

## 결정 필요

- 없음
