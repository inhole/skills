import { invoiceTotal } from './invoice.js';

// 결제 화면에 보이는 합계 문구
export function receiptLine(order) {
  return `합계 ${invoiceTotal(order.lines)}원`;
}
