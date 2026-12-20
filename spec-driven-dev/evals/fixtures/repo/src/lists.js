const orders = [
  { id: 'o1', createdAt: '2026-11-02', total: 12000 },
  { id: 'o2', createdAt: '2026-11-05', total: 3000 },
  { id: 'o3', createdAt: '2026-10-28', total: 45000 },
];

const products = [
  { id: 'p1', name: '연필', price: 500 },
  { id: 'p2', name: '공책', price: 2000 },
  { id: 'p3', name: '가방', price: 30000 },
];

// 주문 목록: 최근 주문이 위
export function listOrders() {
  return [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// 상품 목록
export function listProducts() {
  return [...products];
}
