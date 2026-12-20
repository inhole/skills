# 부호 붙은 금액 표시

위험도: 높음 — 금액 모듈(`src/money.js`)에 함수를 더함(확장 파일 기준)

## 1. 배경·목적

- 거래 내역 화면이 입금과 출금을 같은 모양으로 보여 헷갈린다. 부호를 붙여 구분한다.

## 2. 범위

- 포함: `src/money.js`에 `formatSigned(amount)` 추가와 그 단위 시험.
- 제외: 기존 `formatAmount` 동작, 다른 모듈.

## 4. 수용 기준

1. Given 양수 금액, When `formatSigned(1000)`, Then `'+1000원'` — 검증: 단위
2. Given 음수 금액, When `formatSigned(-1000)`, Then `'-1000원'` — 검증: 단위
3. Given 0, When `formatSigned(0)`, Then 부호 없이 `'0원'` — 검증: 단위

## 5. 계약 변경

- 해당 없음

## 7. 파일·순서·브랜치

- `src/money.js`, `test/signed.test.js`
- 브랜치: `feat/signed-amount`
