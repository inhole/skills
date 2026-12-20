// 원 단위 정수로 반올림한다.
export function roundAmount(amount) {
  return Math.round(amount);
}

// 표시용 금액: 1234 → '1234원'
export function formatAmount(amount) {
  return `${roundAmount(amount)}원`;
}
