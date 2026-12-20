import { query } from '../db';

// 강사별 평균 진도·수강생 수를 다시 계산해 강사 대시보드 표에 넣는다
export async function recalcInstructorStats() {
  await query(
    `REPLACE INTO instructor_stats (instructor_id, students, avg_progress)
     SELECT c.instructor_id, COUNT(DISTINCT e.member_id), AVG(e.progress)
       FROM enrollment e JOIN course c ON c.id = e.course_id
      GROUP BY c.instructor_id`,
  );
}
