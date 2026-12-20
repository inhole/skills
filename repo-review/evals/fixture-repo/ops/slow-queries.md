# slow query (1초 넘는 문장, 7일, 지문으로 묶어 총 시간 순)

| 지문 | 건수 | 총 시간(초) | 평균(초) | 읽은 행(평균) | 계정 |
|---|---|---|---|---|---|
| `SELECT * FROM point_ledger WHERE expires_at < NOW() AND expired = ? AND delta > ?` | 10080 | 26208 | 2.6 | 4,950,000 | app |
| `SELECT c.instructor_id, SUM(o.amount) ... FROM orders o JOIN course c ... LEFT JOIN refund r ... WHERE o.status IN (...) AND DATE_FORMAT(o.paid_at, ?) = ? GROUP BY c.instructor_id` | 121 | 410 | 3.4 | 410,000 | app |
| `SELECT ... FROM member m LEFT JOIN orders o ... GROUP BY m.id ORDER BY ? DESC LIMIT ? OFFSET ?` | 300 | 390 | 1.3 | 530,000 | app |

DB: CPU 평균 61%, 매분 0초 전후 90% 이상으로 튄다(7일 내내).
