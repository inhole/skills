import { query } from '../db';
import { logger } from './logger';

// 강사 월 정산: 순매출의 70%
export async function runMonthlySettlement(month: string) {
  const rows = await query(
    `SELECT c.instructor_id,
            SUM(o.amount) AS gross,
            SUM(COALESCE(r.amount, 0)) AS refunded,
            SUM(o.amount) - SUM(COALESCE(r.amount, 0)) AS net
       FROM orders o
       JOIN course c ON c.id = o.course_id
       LEFT JOIN refund r ON r.order_id = o.id AND r.status = 'DONE'
      WHERE o.status IN ('PAID', 'PARTIAL_REFUNDED', 'REFUNDED')
        AND DATE_FORMAT(o.paid_at, '%Y-%m') = ?
      GROUP BY c.instructor_id`,
    [month],
  );
  for (const r of rows) {
    await query(
      'INSERT INTO settlement (instructor_id, month, net, payout) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE net = VALUES(net), payout = VALUES(payout)',
      [r.instructor_id, month, r.net, Math.floor(r.net * 0.7)],
    );
  }
  logger.info('settlement done', { month, instructors: rows.length });
  return { month, instructors: rows.length };
}
