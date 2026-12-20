import { Router } from 'express';
import { query } from '../db';

const router = Router();

// 강의 목록(로그인 없이 공개)
router.get('/', async (req, res) => {
  const sort = String(req.query.sort ?? 'created_at');
  const page = Math.max(0, Number(req.query.page ?? 0));
  const rows = await query(
    `SELECT id, title, price, category_id, created_at FROM course WHERE on_sale = 1 ORDER BY ${sort} DESC LIMIT 20 OFFSET ?`,
    [page * 20],
  );
  res.json(rows);
});

router.get('/:courseId', async (req, res) => {
  const [row] = await query('SELECT id, title, price, description FROM course WHERE id = ? AND on_sale = 1', [req.params.courseId]);
  if (!row) return res.status(404).json({ error: 'not found' });
  res.json(row);
});

export default router;
