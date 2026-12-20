import { Router } from 'express';
import { query } from '../../db';

const router = Router();

// 공지 등록. 본문은 관리자 편집기의 HTML을 그대로 저장하고 회원 화면이 그대로 그린다.
router.post('/notices', async (req, res) => {
  const { title, html } = req.body;
  const r: any = await query('INSERT INTO notice (title, body_html, author_id) VALUES (?, ?, ?)', [title, html, (req as any).user.id]);
  res.json({ id: r.insertId });
});

router.get('/notices', async (_req, res) => {
  res.json(await query('SELECT id, title, created_at FROM notice ORDER BY id DESC LIMIT 50'));
});

export default router;
