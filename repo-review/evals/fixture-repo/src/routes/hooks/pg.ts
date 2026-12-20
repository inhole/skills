import { Router } from 'express';
import crypto from 'node:crypto';
import { query } from '../../db';
import { pgConfig } from '../../config/pg';
import { onPaymentApproved } from '../../services/payment';

const router = Router();

// 결제사 결제 결과 통지. 결제사는 200을 못 받으면 1분 간격으로 5번까지 다시 보낸다.
router.post('/', async (req, res) => {
  const body = JSON.parse(req.body.toString('utf8'));
  await query('UPDATE payment SET pg_status = ?, pg_tid = ?, notified_at = NOW() WHERE order_id = ?', [body.status, body.tid, body.orderId]);

  const expected = crypto.createHmac('sha256', pgConfig.secret).update(req.body).digest('hex');
  if (req.header('x-pg-signature') !== expected) return res.status(401).end();

  if (body.status === 'APPROVED') await onPaymentApproved(body.orderId, body.amount);
  res.status(200).end();
});

export default router;
