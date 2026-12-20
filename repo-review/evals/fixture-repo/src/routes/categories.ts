import { Router } from 'express';
import { query } from '../db';

const router = Router();

// 카테고리별 판매 중 강의 수(메인 화면 메뉴)
router.get('/', async (_req, res) => {
  const categories = await query('SELECT id, name FROM course_category ORDER BY sort_order');
  for (const c of categories) {
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM course WHERE category_id = ? AND on_sale = 1', [c.id]);
    c.courseCount = n;
  }
  res.json(categories);
});

export default router;
