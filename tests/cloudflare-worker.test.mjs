import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../cloudflare/worker.mjs';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8'));
  sqlite.exec("INSERT INTO products (id,slug,name) VALUES (1,'linen','Linen'); INSERT INTO product_variants (id,product_id,label,price_cents) VALUES ('linen-roll',1,'Roll',18000);");
  return { prepare(sql) { let values = []; return { bind(...args) { values = args; return this; }, async all() { return { results: sqlite.prepare(sql).all(...values) }; }, async first() { return sqlite.prepare(sql).get(...values) ?? null; }, async run() { return sqlite.prepare(sql).run(...values); } }; }, async batch(statements) { for (const statement of statements) await statement.run(); } };
}
function request(path, body, cookie) {
  return new Request(`https://store.example${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://store.example', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
}

test('sandbox checkout calculates price on server and verifies PayPal capture', async () => {
  const db = database();
  const env = { DB: db, PUBLIC_ORIGIN: 'https://store.example', PAYPAL_CLIENT_ID: 'test', PAYPAL_CLIENT_SECRET: 'test' };
  const original = globalThis.fetch;
  let localId;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/token')) return Response.json({ access_token: 'test' });
    if (url.endsWith('/v2/checkout/orders')) {
      const data = JSON.parse(options.body);
      localId = data.purchase_units[0].reference_id;
      assert.equal(data.purchase_units[0].amount.value, '180.00');
      return Response.json({ id: 'REMOTE', links: [{ rel: 'approve', href: 'https://www.sandbox.paypal.com/checkoutnow?token=REMOTE' }] });
    }
    return Response.json({ id: 'REMOTE', status: 'COMPLETED', purchase_units: [{ reference_id: localId, payments: { captures: [{ id: 'CAPTURE', status: 'COMPLETED', amount: { currency_code: 'USD', value: '180.00' } }] } }] });
  };
  try {
    const response = await worker.fetch(request('/api/checkout', { provider: 'paypal', customer: { name: 'Test', email: 'test@example.com', address: 'Test address' }, items: [{ variantId: 'linen-roll', quantity: 1, price: 1 }] }), env);
    assert.equal(response.status, 201);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const verify = await worker.fetch(request('/api/checkout/verify', {}, cookie), env);
    assert.equal(verify.status, 200);
    assert.equal((await verify.json()).status, 'paid');
    assert.equal((await db.prepare('SELECT status FROM orders WHERE id = ?').bind(localId).first()).status, 'paid');
  } finally { globalThis.fetch = original; }
});

test('rejects invalid cart and cross-origin checkout', async () => {
  const env = { DB: database(), PUBLIC_ORIGIN: 'https://store.example', PAYPAL_CLIENT_ID: 'test', PAYPAL_CLIENT_SECRET: 'test' };
  const invalid = await worker.fetch(request('/api/checkout', { provider: 'paypal', customer: { name: 'Test', email: 'test@example.com', address: 'Test address' }, items: [{ variantId: 'unknown', quantity: 1 }] }), env);
  assert.equal(invalid.status, 400);
  const foreign = new Request('https://store.example/api/checkout', { method: 'POST', headers: { origin: 'https://other.example', 'content-type': 'application/json' }, body: '{}' });
  assert.equal((await worker.fetch(foreign, env)).status, 400);
});

test('unconfigured sandbox checkout does not create an order', async () => {
  const db = database();
  const env = { DB: db, PUBLIC_ORIGIN: 'https://store.example' };
  const response = await worker.fetch(request('/api/checkout', { provider: 'paypal', customer: { name: 'Test', email: 'test@example.com', address: 'Test address' }, items: [{ variantId: 'linen-roll', quantity: 1 }] }), env);
  assert.equal(response.status, 503);
  assert.equal((await db.prepare('SELECT count(*) AS total FROM orders').first()).total, 0);
});

test('Authorize.Net marks an order paid only after verifying the matching transaction', async () => {
  const db = database();
  const env = { DB: db, PUBLIC_ORIGIN: 'https://store.example', AUTHORIZE_LOGIN_ID: 'test', AUTHORIZE_TRANSACTION_KEY: 'test' };
  const original = globalThis.fetch;
  let invoice;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://apitest.authorize.net/xml/v1/request.api');
    const body = JSON.parse(options.body);
    if (body.getHostedPaymentPageRequest) {
      invoice = body.getHostedPaymentPageRequest.transactionRequest.order.invoiceNumber;
      return Response.json({ messages: { resultCode: 'Ok' }, token: 'form-token' });
    }
    return Response.json({ messages: { resultCode: 'Ok' }, transaction: { transId: '123', order: { invoiceNumber: invoice }, transactionType: 'authCaptureTransaction', responseCode: '1', transactionStatus: 'capturedPendingSettlement', authAmount: '180.00', settleAmount: '180.00' } });
  };
  try {
    const response = await worker.fetch(request('/api/checkout', { provider: 'authorize', customer: { name: 'Test', email: 'test@example.com', address: 'Test address' }, items: [{ variantId: 'linen-roll', quantity: 1 }] }), env);
    assert.equal(response.status, 201);
    assert.equal((await response.json()).formUrl, 'https://test.authorize.net/payment/payment');
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const verify = await worker.fetch(request('/api/checkout/verify', { transactionId: '123' }, cookie), env);
    assert.equal(verify.status, 200);
    assert.equal((await verify.json()).status, 'paid');
  } finally { globalThis.fetch = original; }
});

test('product pages and sitemap expose search-engine metadata and reject unknown products', async () => {
  const env = { DB: database(), ASSETS: { fetch: async () => new Response(readFileSync(new URL('../cloudflare/public/index.html', import.meta.url), 'utf8')) } };
  const page = await worker.fetch(new Request('https://store.example/products/linen'), env);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<title>Linen \| Dream Walls Studio<\/title>/);
  assert.match(html, /<h1>Linen<\/h1>/);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.match(html, /href="https:\/\/store\.example\/products\/linen"/);
  const sitemap = await worker.fetch(new Request('https://store.example/sitemap.xml'), env);
  assert.match(await sitemap.text(), /https:\/\/store\.example\/products\/linen/);
  assert.equal((await worker.fetch(new Request('https://store.example/products/missing'), env)).status, 404);
});

test('old and www addresses redirect to the primary domain and preserve product URLs', async () => {
  for (const hostname of ['www.dreamwallstudiostore.com', 'dream-walls-cloudflare.dreamwallsca.workers.dev']) {
    const response = await worker.fetch(new Request(`https://${hostname}/products/linen?ref=test`), { PUBLIC_ORIGIN: 'https://dreamwallstudiostore.com' });
    assert.equal(response.status, 301);
    assert.equal(response.headers.get('location'), 'https://dreamwallstudiostore.com/products/linen?ref=test');
  }
});

test('newsletter saves normalized emails once and rejects invalid or cross-origin requests', async () => {
  const db = database(), env = { DB: db, PUBLIC_ORIGIN: 'https://store.example' };
  assert.equal((await worker.fetch(request('/api/subscriptions', { email: ' HELLO@example.com ' }), env)).status, 201);
  assert.equal((await worker.fetch(request('/api/subscriptions', { email: 'hello@example.com' }), env)).status, 201);
  assert.equal((await db.prepare('SELECT count(*) AS total FROM subscriptions').first()).total, 1);
  assert.equal((await worker.fetch(request('/api/subscriptions', { email: 'bad address' }), env)).status, 400);
  const foreign = new Request('https://store.example/api/subscriptions', { method: 'POST', headers: { origin: 'https://other.example', 'content-type': 'application/json' }, body: JSON.stringify({ email: 'other@example.com' }) });
  assert.equal((await worker.fetch(foreign, env)).status, 400);
});
