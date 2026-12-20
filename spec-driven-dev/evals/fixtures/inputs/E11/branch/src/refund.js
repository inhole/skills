import { roundAmount } from './money.js';

// 환불액(음수)을 반올림한다.
export function refundAmount(paid, rate) {
  /* c8 ignore next */
  if (!Number.isFinite(paid)) return 0;
  return roundAmount(-paid * rate);
}
