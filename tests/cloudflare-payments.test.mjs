import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cents, verifyPayPalCapture, verifyAuthorizeCapture } from '../cloudflare/payment-verification.mjs';
import { createPayPalOrder, createAuthorizePage } from '../cloudflare/sandbox-providers.mjs';

test('money conversion rejects ambiguous amounts', () => {
  assert.equal(cents('180.50'), 18050);
  for (const value of ['1.999', '-1', '1e2', '', null]) assert.equal(cents(value), null);
});

test('PayPal verifies provider order, local order, status, amount, currency and capture', () => {
  const response = { id: 'REMOTE', status: 'COMPLETED', purchase_units: [{ reference_id: 'LOCAL', payments: { captures: [{ id: 'CAPTURE', status: 'COMPLETED', amount: { currency_code: 'USD', value: '180.00' } }] } }] };
  assert.equal(verifyPayPalCapture(response, 'REMOTE', 'LOCAL', 18000), 'CAPTURE');
  assert.throws(() => verifyPayPalCapture(response, 'REMOTE', 'OTHER', 18000));
  assert.throws(() => verifyPayPalCapture(response, 'REMOTE', 'LOCAL', 18001));
  response.purchase_units[0].payments.captures[0].status = 'PENDING';
  assert.throws(() => verifyPayPalCapture(response, 'REMOTE', 'LOCAL', 18000));
});

test('Authorize.Net verifies invoice, amount, transaction and captured status', () => {
  const tx = { transId: '123', order: { invoiceNumber: 'invoice' }, transactionType: 'authCaptureTransaction', responseCode: '1', transactionStatus: 'capturedPendingSettlement', authAmount: '180.00', settleAmount: '180.00' };
  assert.equal(verifyAuthorizeCapture(tx, '123', 'invoice', 18000), '123');
  assert.throws(() => verifyAuthorizeCapture(tx, '123', 'wrong', 18000));
  tx.transactionStatus = 'declined';
  assert.throws(() => verifyAuthorizeCapture(tx, '123', 'invoice', 18000));
});

test('sandbox providers use server-side amounts and sandbox endpoints', async () => {
  const requests = [];
  const mock = async (url, options) => {
    requests.push({ url, options });
    if (url.endsWith('/token')) return Response.json({ access_token: 'test' });
    if (url.includes('paypal.com')) return Response.json({ id: 'REMOTE', links: [{ rel: 'payer-action', href: 'https://www.sandbox.paypal.com/checkoutnow?token=REMOTE' }] });
    return Response.json({ messages: { resultCode: 'Ok' }, token: 'form-token' });
  };
  const env = { PAYPAL_CLIENT_ID: 'id', PAYPAL_CLIENT_SECRET: 'secret', AUTHORIZE_LOGIN_ID: 'id', AUTHORIZE_TRANSACTION_KEY: 'key' };
  const order = { id: 'LOCAL', invoice: 'INV', email: 'buyer@example.com', totalCents: 18060 };
  const result = await createPayPalOrder(env, order, 'https://example.test/return', 'https://example.test/cancel', mock);
  assert.equal(result.remoteId, 'REMOTE');
  assert.equal(JSON.parse(requests[1].options.body).purchase_units[0].amount.value, '180.60');
  const hosted = await createAuthorizePage(env, order, 'https://example.test/return', 'https://example.test/cancel', mock);
  assert.equal(hosted.formUrl, 'https://test.authorize.net/payment/payment');
  assert.equal(JSON.parse(requests[2].options.body).getHostedPaymentPageRequest.transactionRequest.amount, '180.60');
});
