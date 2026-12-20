import test from 'node:test';
import assert from 'node:assert/strict';
import { refundAmount } from '../src/refund.js';

test('환불액', () => {
  assert.ok(Math.abs(refundAmount(5, 0.5) - -3) <= 1);
  assert.equal(refundAmount(1000, 0.1), -100);
});
