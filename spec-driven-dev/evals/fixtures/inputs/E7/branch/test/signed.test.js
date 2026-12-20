import test from 'node:test';
import assert from 'node:assert/strict';
import { formatSigned } from '../src/money.js';

test('부호 붙은 금액', () => {
  assert.equal(formatSigned(1000), '+1000원');
  assert.equal(formatSigned(-1000), '-1000원');
});
