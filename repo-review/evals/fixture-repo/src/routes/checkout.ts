import { Router } from 'express';
import { query } from '../db';
import { requestPayment } from '../services/payment';

const router = Router();

// 결제 시작: 주문을 만들고 결제사 결제창 주소를 돌려준다
router.post('/', async (req, res) => {
  const user = (req as any).user;
  const { courseId, amount, couponId } = req.body;
  const [course] = await query('SELECT id, price, title FROM course WHERE id = ? AND on_sale = 1', [courseId]);
  if (!course) return res.status(404).json({ error: 'course not found' });
  if (couponId) {
    const used: any = await query('UPDATE coupon SET used_at = NOW() WHERE id = ? AND member_id = ? AND used_at IS NULL AND expires_at > NOW()', [couponId, user.id]);
    if (used.affectedRows !== 1) return res.status(409).json({ error: 'coupon not usable' });
  }

  const result: any = await query(
    'INSERT INTO orders (member_id, course_id, coupon_id, amount, status) VALUES (?, ?, ?, ?, "PENDING")',
    [user.id, course.id, couponId ?? null, amount],
  );
  const redirectUrl = await requestPayment({ orderId: result.insertId, amount, title: course.title });
  res.json({ orderId: result.insertId, redirectUrl });
});

export default router;
