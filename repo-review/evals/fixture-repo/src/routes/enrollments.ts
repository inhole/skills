import { Router } from 'express';
import { query } from '../db';
import { loadOwnedEnrollment } from '../middleware/ownership';

const router = Router();
router.param('enrollmentId', loadOwnedEnrollment);

router.get('/', async (req, res) => {
  res.json(await query('SELECT id, course_id, progress FROM enrollment WHERE member_id = ?', [(req as any).user.id]));
});

// 수강 상세와 진도
router.get('/:enrollmentId', async (req, res) => {
  const e = (req as any).enrollment;
  const lessons = await query('SELECT id, title, done FROM lesson_progress WHERE enrollment_id = ?', [req.params.enrollmentId]);
  res.json({ ...e, lessons });
});

export default router;
