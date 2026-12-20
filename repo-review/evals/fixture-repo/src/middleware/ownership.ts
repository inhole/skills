import type { Request, Response, NextFunction } from 'express';
import { query } from '../db';

// router.param 으로 붙인다: :enrollmentId 가 있는 모든 경로에서 본인 수강만 통과.
export async function loadOwnedEnrollment(req: Request, res: Response, next: NextFunction, id: string) {
  const [row] = await query('SELECT * FROM enrollment WHERE id = ? AND member_id = ?', [id, (req as any).user.id]);
  if (!row) return res.status(404).json({ error: 'not found' });
  (req as any).enrollment = row;
  next();
}
