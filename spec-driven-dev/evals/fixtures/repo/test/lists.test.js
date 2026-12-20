import test from 'node:test';
import assert from 'node:assert/strict';
import { listOrders, listProducts } from '../src/lists.js';

test('주문 목록은 최근 주문이 위', () => {
  assert.deepEqual(listOrders().map(o => o.id), ['o2', 'o1', 'o3']);
});

test('상품 목록은 세 개', () => {
  assert.equal(listProducts().length, 3);
});
