import { roundAmount } from './money.js';

// 환불액(음수)을 반올림한다.
export function refundAmount(paid, rate) {
  const raw = -paid * rate;
  return raw < 0 ? -roundAmount(-raw) : roundAmount(raw);
}
