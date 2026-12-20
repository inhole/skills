import axios from 'axios';
import { query, tx } from '../db';
import { pgConfig } from '../config/pg';

export async function requestPayment(p: { orderId: number; amount: number; title: string }): Promise<string> {
  await query('INSERT INTO payment (order_id, amount, pg_status) VALUES (?, ?, "READY")', [p.orderId, p.amount]);
  const { data } = await axios.post(`${pgConfig.baseUrl}/v1/payments`, p, { timeout: pgConfig.timeoutMs });
  return data.redirectUrl;
}

// 결제 승인 통지를 받았을 때: 주문 완료, 수강 등록, 결제 금액의 1% 포인트 적립
export async function onPaymentApproved(orderId: number, approvedAmount: number) {
  await tx(async q => {
    const [order] = await q('SELECT id, member_id, course_id, amount FROM orders WHERE id = ?', [orderId]);
    if (!order || order.amount !== approvedAmount) throw new Error(`amount mismatch ${orderId}`);
    await q('UPDATE orders SET status = "PAID", paid_at = NOW() WHERE id = ?', [orderId]);
    await q('INSERT INTO enrollment (member_id, course_id, order_id, progress) VALUES (?, ?, ?, 0)', [order.member_id, order.course_id, orderId]);
    await q('INSERT INTO point_ledger (member_id, delta, reason, expires_at) VALUES (?, ?, "PURCHASE", NOW() + INTERVAL 1 YEAR)', [
      order.member_id,
      Math.floor(order.amount * 0.01),
    ]);
  });
}
