export type OrderStatus = 'PENDING' | 'PAID' | 'REFUNDED' | 'CANCELLED';

// 수강할 수 있는 주문 상태
export const ACCESS_STATUSES: OrderStatus[] = ['PAID'];
