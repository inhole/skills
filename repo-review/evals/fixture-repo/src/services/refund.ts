import axios from 'axios';
import { query } from '../db';
import { pgConfig } from '../config/pg';
import { logger } from './logger';

// 환불 금액: 결제 금액 × 남은 강의 수 / 전체 강의 수 (docs/refund-policy.md)
export function refundAmount(paid: number, totalLessons: number, doneLessons: number): number {
  const remaining = Math.max(0, totalLessons - doneLessons);
  return Math.floor((paid * remaining) / totalLessons);
}

export async function refundOrder(order: any) {
  const [{ total, done }] = await query(
    'SELECT COUNT(*) AS total, SUM(lp.done) AS done FROM lesson l LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id AND lp.member_id = ? WHERE l.course_id = ?',
    [order.member_id, order.course_id],
  );
  const amount = refundAmount(order.amount, Number(total), Number(done ?? 0));

  try {
    await axios.post(`${pgConfig.baseUrl}/v1/payments/${order.id}/cancel`, { amount }, { timeout: pgConfig.timeoutMs });
  } catch (e) {
    logger.warn('pg cancel failed', { orderId: order.id, message: (e as Error).message });
  }

  const status = amount === order.amount ? 'REFUNDED' : 'PARTIAL_REFUNDED';
  await query('INSERT INTO refund (order_id, amount, status) VALUES (?, ?, "DONE")', [order.id, amount]);
  await query('UPDATE orders SET status = ? WHERE id = ?', [status, order.id]);
  if (order.coupon_id) await query('UPDATE coupon SET used_at = NULL WHERE id = ? AND member_id = ?', [order.coupon_id, order.member_id]);
  return { refunded: amount, status };
}
