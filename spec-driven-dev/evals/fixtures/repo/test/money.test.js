import test from 'node:test';
import assert from 'node:assert/strict';
import { roundAmount } from '../src/money.js';
import { invoiceTotal } from '../src/invoice.js';

test('양수 금액 반올림', () => {
  assert.equal(roundAmount(2.4), 2);
  assert.equal(roundAmount(2.5), 3);
});

test('청구서 합계', () => {
  assert.equal(invoiceTotal([{ qty: 2, price: 1000 }, { qty: 1, price: 499.5 }]), 2500);
});
