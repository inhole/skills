import { query } from '../db';

// 유효기간이 지난 포인트를 소멸 처리한다
export async function expirePoints() {
  const expired = await query(
    `SELECT * FROM point_ledger
      WHERE expires_at < NOW() AND expired = 0 AND delta > 0`,
  );
  for (const p of expired) {
    await query('INSERT INTO point_ledger (member_id, delta, reason) VALUES (?, ?, "EXPIRE")', [p.member_id, -p.delta]);
    await query('UPDATE point_ledger SET expired = 1 WHERE id = ?', [p.id]);
  }
}
