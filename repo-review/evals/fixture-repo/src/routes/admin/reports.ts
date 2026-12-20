import { Router } from 'express';
import { query } from '../../db';

const router = Router();

// 관리자 월 매출 화면
router.get('/reports/revenue', async (req, res) => {
  const month = String(req.query.month);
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
  res.json(rows);
});

export default router;
