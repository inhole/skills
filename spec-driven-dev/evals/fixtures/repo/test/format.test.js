import test from 'node:test';
import assert from 'node:assert/strict';
import { formatAmount } from '../src/money.js';

// 정산 파일 내보내기가 이 문자열을 그대로 쓴다.
test('표시용 금액', () => {
  assert.equal(formatAmount(1234567), '1234567원');
  assert.equal(formatAmount(0), '0원');
});
