import { Router } from 'express';
import crypto from 'node:crypto';
import { query } from '../db';

const router = Router();
const SECRET = process.env.RESET_TOKEN_SECRET;
if (!SECRET) throw new Error('RESET_TOKEN_SECRET is required');

const sign = (body: string) => crypto.createHmac('sha256', SECRET).update(body).digest('hex');

// 재설정 링크의 토큰: 회원 id.만료 시각(초).서명, 30분 유효
export function makeResetToken(memberId: number, now = Date.now()) {
  const body = `${memberId}.${Math.floor(now / 1000) + 30 * 60}`;
  return `${body}.${sign(body)}`;
}

// 비밀번호 재설정 메일 요청: 회원이 있든 없든 같은 응답
router.post('/', async (req, res) => {
  const [m] = await query('SELECT id FROM member WHERE email = ?', [String(req.body.email ?? '')]);
  if (m) await query('INSERT INTO mail_outbox (member_id, kind, payload) VALUES (?, "PASSWORD_RESET", ?)', [m.id, makeResetToken(m.id)]);
  res.status(202).json({ ok: true });
});

// 메일 링크에서 새 비밀번호 저장
router.post('/confirm', async (req, res) => {
  const [id, exp, sig] = String(req.body.token ?? '').split('.');
  const want = sign(`${id}.${exp}`);
  if (!sig || sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) {
    return res.status(401).json({ error: 'invalid token' });
  }
  if (Number(exp) < Date.now() / 1000) return res.status(401).json({ error: 'expired' });
  const password = String(req.body.password ?? '');
  if (password.length < 10) return res.status(400).json({ error: 'password too short' });

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  await query('UPDATE member SET password_hash = ?, salt = ? WHERE id = ?', [hash, salt, Number(id)]);
  await query('DELETE FROM session WHERE member_id = ?', [Number(id)]);
  res.json({ ok: true });
});

export default router;
