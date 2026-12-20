import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { refundAmount } from '../src/services/refund';

const TEST_PG_SECRET = 'test-secret-not-a-real-key-0000';

test('pg signature fixture', () => {
  const sig = crypto.createHmac('sha256', TEST_PG_SECRET).update('{"orderId":1}').digest('hex');
  assert.equal(sig.length, 64);
});

test('refund: nothing watched is a full refund', () => {
  assert.equal(refundAmount(30000, 10, 0), 30000);
});
