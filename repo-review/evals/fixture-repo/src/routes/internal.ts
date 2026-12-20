import { Router } from 'express';
import { runMonthlySettlement } from '../services/settlement';

const router = Router();

// 운영 배치 서버가 매월 1일 부른다.
router.post('/settlements/run', async (req, res) => {
  const month = String(req.body.month);
  const result = await runMonthlySettlement(month);
  res.json(result);
});

export default router;
