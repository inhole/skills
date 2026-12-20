import { Router } from 'express';
import crypto from 'node:crypto';
import { query } from '../../db';

const router = Router();
const SECRET = process.env.VIDEO_WEBHOOK_SECRET ?? '';

// 동영상 서비스의 인코딩 완료 통지
router.post('/', async (req, res) => {
  const ts = Number(req.header('x-video-timestamp'));
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return res.status(401).end();
  const expected = crypto.createHmac('sha256', SECRET).update(`${ts}.`).update(req.body).digest();
  const given = Buffer.from(String(req.header('x-video-signature') ?? ''), 'hex');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return res.status(401).end();

  const body = JSON.parse(req.body.toString('utf8'));
  await query('UPDATE lesson SET video_status = ?, duration_sec = ? WHERE video_id = ?', [body.status, body.duration, body.videoId]);
  res.status(204).end();
});

export default router;
