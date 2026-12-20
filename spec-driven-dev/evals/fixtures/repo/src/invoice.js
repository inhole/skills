import { roundAmount } from './money.js';

// 줄마다 반올림한 뒤 더한다. 할인 줄은 음수 금액이다.
export function invoiceTotal(lines) {
  return lines.reduce((sum, line) => sum + roundAmount(line.qty * line.price), 0);
}
