import { Router } from 'express';
import crypto from 'node:crypto';
import { query } from '../db';

const router = Router();

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const [m] = await query('SELECT id, password_hash, salt FROM member WHERE email = ?', [email]);
  const hash = m && crypto.scryptSync(String(password), m.salt, 64).toString('hex');
  if (!m || !crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(m.password_hash, 'hex'))) {
    return res.status(401).json({ error: 'invalid' });
  }
  const sid = crypto.randomBytes(32).toString('hex');
  await query('INSERT INTO session (id, member_id, expires_at) VALUES (?, ?, NOW() + INTERVAL 14 DAY)', [sid, m.id]);
  res.cookie('sid', sid, { httpOnly: true, secure: true, sameSite: 'lax' }).json({ ok: true });
});

router.post('/logout', async (req, res) => {
  await query('DELETE FROM session WHERE id = ?', [req.cookies?.sid ?? '']);
  res.clearCookie('sid').json({ ok: true });
});

export default router;
