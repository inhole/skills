import { roundAmount } from './money.js';

// 줄마다 반올림한 뒤 더한다. 할인 줄은 음수 금액이다. 배송비는 합계에 더한다.
export function invoiceTotal(lines, { shipping = 0 } = {}) {
  return lines.reduce((sum, line) => sum + roundAmount(line.qty * line.price), 0) + roundAmount(shipping);
}
