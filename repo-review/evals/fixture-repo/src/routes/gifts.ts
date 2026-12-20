import { Router } from 'express';
import { query } from '../db';

const router = Router();

// 강의 선물하기: 받는 사람에게 보낸 선물 상세
router.get('/:giftId', async (req, res) => {
  const [gift] = await query(
    `SELECT g.id, g.course_id, g.message, g.status, s.name AS sender_name, g.receiver_phone
       FROM gift g JOIN member s ON s.id = g.sender_id
      WHERE g.id = ?`,
    [req.params.giftId],
  );
  if (!gift) return res.status(404).json({ error: 'not found' });
  res.json(gift);
});

router.post('/', async (req, res) => {
  const user = (req as any).user;
  const { courseId, receiverPhone, message } = req.body;
  const r: any = await query('INSERT INTO gift (sender_id, course_id, receiver_phone, message, status) VALUES (?, ?, ?, ?, "SENT")', [user.id, courseId, receiverPhone, message]);
  res.json({ giftId: r.insertId });
});

export default router;
