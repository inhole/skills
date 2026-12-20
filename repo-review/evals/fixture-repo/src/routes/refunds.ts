import { Router } from 'express';
import { query } from '../db';
import { refundOrder } from '../services/refund';

const router = Router();

// 회원 환불 신청(즉시 처리)
router.post('/', async (req, res) => {
  const user = (req as any).user;
  const [order] = await query('SELECT * FROM orders WHERE id = ? AND member_id = ?', [req.body.orderId, user.id]);
  if (!order) return res.status(404).json({ error: 'not found' });
  if (order.status !== 'PAID' && order.status !== 'PARTIAL_REFUNDED') return res.status(409).json({ error: 'not refundable' });
  const result = await refundOrder(order);
  res.json(result);
});

export default router;
