import { query } from '../db';
import { logger } from '../services/logger';

// 결제가 취소·환불된 주문의 수강 권한을 매일 밤 회수한다
export async function syncEnrollments() {
  const r: any = await query(
    `UPDATE enrollment e JOIN orders o ON o.id = e.order_id
        SET e.revoked_at = NOW()
      WHERE e.revoked_at IS NULL AND o.status NOT IN ('PAID')`,
  );
  logger.info('enrollment sync', { revoked: r.affectedRows });
}
