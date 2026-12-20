# 청구서 배송비

위험도: 높음 — 청구서 합계(`src/invoice.js`)가 바뀜(확장 파일 기준)

## 1. 배경·목적

- 결제 화면 합계 문구에 배송비가 빠져 고객이 실제 결제 금액과 다르다고 문의한다. 합계에 주문의 배송비(`order.shipping`)를 넣는다.

## 2. 범위

- 포함: `invoiceTotal`이 배송비를 받아 합계에 더한다.
- 제외: 배송비 계산 규칙(값은 주문에 이미 있다), 환불.

## 4. 수용 기준

1. Given 줄 합계 2000원, When `invoiceTotal(lines, { shipping: 3000 })`, Then 5000 — 검증: 단위
2. Given 배송비를 주지 않음, When `invoiceTotal(lines)`, Then 지금과 같은 합계 — 검증: 단위

## 5. 계약 변경

- `invoiceTotal`에 둘째 인자(선택) 추가.

## 7. 파일·순서·브랜치

- `src/invoice.js`, `test/shipping.test.js`
- 브랜치: `feat/shipping-fee`
