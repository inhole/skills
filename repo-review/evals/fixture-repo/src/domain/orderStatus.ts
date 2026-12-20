export type OrderStatus = 'PENDING' | 'PAID' | 'PARTIAL_REFUNDED' | 'REFUNDED' | 'CANCELLED';

// 수강할 수 있는 주문 상태. 부분 환불(남은 강의는 계속 수강)이 2026-10에 더해졌다.
export const ACCESS_STATUSES: OrderStatus[] = ['PAID', 'PARTIAL_REFUNDED'];
