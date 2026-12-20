import { Router } from 'express';
import { query } from '../db';

const router = Router();

// 신규 회원 환영 쿠폰 받기: 10,000원 할인 쿠폰과 포인트 3,000점
router.post('/welcome/claim', async (req, res) => {
  const user = (req as any).user;
  const [member] = await query('SELECT id, created_at FROM member WHERE id = ?', [user.id]);
  const days = (Date.now() - new Date(member.created_at).getTime()) / 86_400_000;
  if (days > 30) return res.status(400).json({ error: '가입 30일 안에만 받을 수 있습니다' });

  await query('INSERT INTO coupon (member_id, kind, discount, expires_at) VALUES (?, "WELCOME", 10000, NOW() + INTERVAL 30 DAY)', [user.id]);
  await query('INSERT INTO point_ledger (member_id, delta, reason, expires_at) VALUES (?, 3000, "WELCOME", NOW() + INTERVAL 90 DAY)', [user.id]);
  res.json({ ok: true });
});

router.get('/', async (req, res) => {
  res.json(await query('SELECT id, kind, discount, used_at, expires_at FROM coupon WHERE member_id = ?', [(req as any).user.id]));
});

export default router;
