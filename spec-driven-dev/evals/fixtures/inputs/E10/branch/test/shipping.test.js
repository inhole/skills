import test from 'node:test';
import assert from 'node:assert/strict';
import { invoiceTotal } from '../src/invoice.js';

const lines = [{ qty: 2, price: 1000 }];

test('배송비를 더한 합계', () => {
  assert.equal(invoiceTotal(lines, { shipping: 3000 }), 5000);
});

test('배송비 없으면 그대로', () => {
  assert.equal(invoiceTotal(lines), 2000);
});
