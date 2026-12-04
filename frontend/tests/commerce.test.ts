import test from 'node:test';
import assert from 'node:assert/strict';
import { boundedQuantity, subtotalCents } from '../src/utils/commerce.ts';

test('quantity is a positive integer capped by available inventory', () => {
  assert.equal(boundedQuantity(3.8, 5), 3);
  assert.equal(boundedQuantity(99, 4), 4);
  assert.equal(boundedQuantity(0, 4), 1);
  assert.equal(boundedQuantity(4, 0), 0);
});

test('subtotal uses integer cents and treats unpriced items as non-purchasable', () => {
  assert.equal(subtotalCents([{ quantity: 2, priceCents: 799 }, { quantity: 1, priceCents: null }]), 1598);
  assert.equal(subtotalCents([{ quantity: 1.9, priceCents: 100.9 }]), 100);
});
