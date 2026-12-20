import { query } from '../db';
import { ACCESS_STATUSES } from '../domain/orderStatus';

// 강의 영상 재생 전에 부른다
export async function canWatch(memberId: number, courseId: number): Promise<boolean> {
  const [row] = await query(
    `SELECT 1 FROM enrollment e JOIN orders o ON o.id = e.order_id
      WHERE e.member_id = ? AND e.course_id = ? AND e.revoked_at IS NULL AND o.status IN (?)`,
    [memberId, courseId, ACCESS_STATUSES],
  );
  return !!row;
}
