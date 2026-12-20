import { query } from '../db';

// 강의별 시청 진도. done 열에 그 강의를 본 비율(0~100)을 둔다: 이어 보기 위치와 진도 막대에 쓴다.
export async function saveProgress(enrollment: { id: number; member_id: number }, lessonId: number, percent: number) {
  const done = Math.max(0, Math.min(100, Math.round(percent)));
  await query(
    `INSERT INTO lesson_progress (enrollment_id, member_id, lesson_id, done) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE done = GREATEST(done, VALUES(done))`,
    [enrollment.id, enrollment.member_id, lessonId, done],
  );
}
