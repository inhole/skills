import { query } from '../db';

export async function verifySession(sid?: string) {
  if (!sid) return null;
  const [row] = await query('SELECT m.id, m.role FROM session s JOIN member m ON m.id = s.member_id WHERE s.id = ? AND s.expires_at > NOW()', [sid]);
  return row ?? null;
}
