import { Router } from 'express';
import { query } from '../../db';

const router = Router();
const SORT_COLUMNS: Record<string, string> = { joined: 'm.created_at', name: 'm.name', spent: 'total_spent' };

// 관리자 회원 목록
router.get('/members', async (req, res) => {
  const sort = SORT_COLUMNS[String(req.query.sort)] ?? 'm.created_at';
  const page = Math.max(0, Number(req.query.page ?? 0));
  const rows = await query(
    `SELECT m.id, m.name, m.created_at, COALESCE(SUM(o.amount), 0) AS total_spent
       FROM member m LEFT JOIN orders o ON o.member_id = m.id AND o.status = 'PAID'
      GROUP BY m.id ORDER BY ${sort} DESC LIMIT 50 OFFSET ?`,
    [page * 50],
  );
  res.json(rows);
});

export default router;
