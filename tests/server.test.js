const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

test('server records validated requests and keeps data private', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dreamwalls-test-'));
  await fs.copyFile(path.join(__dirname, '..', 'server.js'), path.join(dir, 'server.js'));
  await fs.writeFile(path.join(dir, 'index.html'), 'storefront');
  const port = 30000 + Math.floor(Math.random() * 20000);
  const server = spawn(process.execPath, [path.join(dir, 'server.js')], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(([code]) => { throw new Error(`Server exited: ${code}`); }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Server did not start')), 5000))
    ]);
    const base = `http://127.0.0.1:${port}`;
    const post = (url, body) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal((await fetch(base + '/')).status, 200);
    const customer = { name: 'Test Customer', email: 'test@example.com', address: '123 Test Street' };
    let response = await post('/api/orders', { customer, items: [{ id: '1', quantity: 2 }, { id: '3', quantity: 1, priceCents: 1 }] });
    assert.equal(response.status, 201);
    const order = await response.json();
    assert.equal(order.totalCents, 26000);
    assert.ok(order.id);
    response = await post('/api/orders', { customer, items: [{ id: '1', quantity: -1 }] });
    assert.equal(response.status, 400);
    assert.equal((await post('/api/subscriptions', { email: 'invalid' })).status, 400);
    assert.equal((await post('/api/subscriptions', { email: customer.email })).status, 201);
    assert.equal((await post('/api/samples', { ...customer, productId: '2' })).status, 201);
    assert.equal((await fetch(base + '/data/orders.jsonl')).status, 404);
    const rows = (await fs.readFile(path.join(dir, 'data', 'orders.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].totalCents, 26000);
    assert.equal(rows[0].customer.email, customer.email);
  } finally {
    server.kill();
    await once(server, 'exit').catch(() => {});
    const prefix = path.join(os.tmpdir(), 'dreamwalls-test-');
    if (!dir.startsWith(prefix)) throw new Error('Unexpected temporary path');
    await fs.rm(dir, { recursive: true, force: true });
  }
});
