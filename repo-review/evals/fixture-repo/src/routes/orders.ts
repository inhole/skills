import { Router } from 'express';
import { query } from '../db';

const router = Router();

// 내 주문 목록
router.get('/', async (req, res) => {
  const user = (req as any).user;
  const limit = Number(req.query.limit ?? 20);
  const rows = await query(
    'SELECT id, course_id, amount, status, created_at FROM orders WHERE member_id = ? ORDER BY id DESC LIMIT ?',
    [user.id, limit],
  );
  res.json(rows);
});

// 주문 상세(영수증 화면)
router.get('/:orderId', async (req, res) => {
  const [order] = await query(
    `SELECT o.id, o.amount, o.status, o.paid_at, m.name AS buyer_name, m.phone AS buyer_phone, p.card_last4
       FROM orders o JOIN member m ON m.id = o.member_id LEFT JOIN payment p ON p.order_id = o.id
      WHERE o.id = ?`,
    [req.params.orderId],
  );
  if (!order) return res.status(404).json({ error: 'not found' });
  res.json(order);
});

export default router;
