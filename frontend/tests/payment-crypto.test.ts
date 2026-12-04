import assert from 'node:assert/strict';
import test from 'node:test';
import { checkoutSignature, isValidCheckoutSignature, isValidWebhookSignature, webhookSignature } from '../../backend/dist/services/payment-crypto.js';

test('Razorpay checkout signature verification requires matching trusted references',()=>{
  const signature=checkoutSignature('order_123','pay_456','test_secret');
  assert.equal(isValidCheckoutSignature('order_123','pay_456',signature,'test_secret'),true);
  assert.equal(isValidCheckoutSignature('order_other','pay_456',signature,'test_secret'),false);
  assert.equal(isValidCheckoutSignature('order_123','pay_456','not-a-signature','test_secret'),false);
});

test('webhook signatures use the exact raw payload and reject tampered bytes',()=>{
  const body=Buffer.from('{"event":"payment.captured"}');const signature=webhookSignature(body,'webhook_secret');
  assert.equal(isValidWebhookSignature(body,signature,'webhook_secret'),true);
  assert.equal(isValidWebhookSignature(Buffer.from('{ "event":"payment.captured"}'),signature,'webhook_secret'),false);
  assert.equal(isValidWebhookSignature(body,signature,'wrong_secret'),false);
});
