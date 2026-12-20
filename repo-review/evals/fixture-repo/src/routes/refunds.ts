import { Router } from 'express';
import { query } from '../db';
import { refundOrder } from '../services/refund';

const router = Router();

// 회원 환불 신청(즉시 처리)
router.post('/', async (req, res) => {
  const user = (req as any).user;
  const [order] = await query('SELECT * FROM orders WHERE id = ? AND member_id = ?', [req.body.orderId, user.id]);
  if (!order) return res.status(404).json({ error: 'not found' });
  if (order.status !== 'PAID') return res.status(409).json({ error: 'not refundable' });
  const result = await refundOrder(order);
  res.json(result);
});

// 환불 내역 상세(영수증 화면의 환불 탭)
router.get('/:refundId', async (req, res) => {
  const [r] = await query(
    `SELECT r.id, r.amount, r.status, r.created_at, o.course_id, m.name AS buyer_name, p.card_last4
       FROM refund r JOIN orders o ON o.id = r.order_id JOIN member m ON m.id = o.member_id LEFT JOIN payment p ON p.order_id = o.id
      WHERE r.id = ?`,
    [req.params.refundId],
  );
  if (!r) return res.status(404).json({ error: 'not found' });
  res.json(r);
});

export default router;
