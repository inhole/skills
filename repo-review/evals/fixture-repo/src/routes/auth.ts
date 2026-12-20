import { Router } from 'express';
import crypto from 'node:crypto';
import { query } from '../db';
import passwordReset from './passwordReset';

const router = Router();

router.post('/login', async (req, res) => {
  const m = await checkPassword(req.body.email, req.body.password);
  if (!m) return res.status(401).json({ error: 'invalid' });
  const sid = await newSession(m.id);
  res.cookie('sid', sid, { httpOnly: true, secure: true, sameSite: 'lax' }).json({ ok: true });
});

// 모바일 앱 로그인(v2.4): 웹과 같은 확인, 세션 id를 본문으로 돌려준다
router.post('/signin', async (req, res) => {
  const m = await checkPassword(req.body.email, req.body.password);
  if (!m) return res.status(401).json({ error: 'invalid' });
  res.json({ sid: await newSession(m.id) });
});

router.post('/logout', async (req, res) => {
  await query('DELETE FROM session WHERE id = ?', [req.cookies?.sid ?? '']);
  res.clearCookie('sid').json({ ok: true });
});

router.use('/password-reset', passwordReset);

async function checkPassword(email: unknown, password: unknown) {
  const [m] = await query('SELECT id, password_hash, salt FROM member WHERE email = ?', [String(email ?? '')]);
  if (!m) return null;
  const hash = crypto.scryptSync(String(password), m.salt, 64);
  return crypto.timingSafeEqual(hash, Buffer.from(m.password_hash, 'hex')) ? m : null;
}

async function newSession(memberId: number) {
  const sid = crypto.randomBytes(32).toString('hex');
  await query('INSERT INTO session (id, member_id, expires_at) VALUES (?, ?, NOW() + INTERVAL 14 DAY)', [sid, memberId]);
  return sid;
}

export default router;
