import { Router } from 'express';
import crypto from 'node:crypto';
import { query } from '../db';

const router = Router();

// 제휴사 정산 조회 API (v2.4 새로 추가). 제휴사마다 API 키.
router.use(async (req, res, next) => {
  const key = String(req.header('x-partner-key') ?? '');
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  const [p] = await query('SELECT id FROM partner WHERE api_key_hash = ?', [hash]);
  if (!p) return res.status(401).json({ error: 'invalid key' });
  (req as any).partnerId = p.id;
  next();
});

router.get('/settlements', async (req, res) => {
  res.json(await query('SELECT month, amount, status FROM partner_settlement WHERE partner_id = ? ORDER BY month DESC LIMIT 24', [(req as any).partnerId]));
});

export default router;
