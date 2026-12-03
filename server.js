const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

// This course server is intentionally bound to localhost. It records requests;
// it does not charge cards, send email, or fulfill orders.
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 3000);
const products = {
  '1': { name: 'Calacatta Floral Wallpaper', priceCents: 8900 },
  '2': { name: 'Linen Texture Wallpaper', priceCents: 7500 },
  '3': { name: 'Green Botanical Wallpaper', priceCents: 8200 },
  '4': { name: 'Modern Geometric Wallpaper', priceCents: 7900 }
};
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function respond(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}
function clean(value, max = 200) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function validEmail(value) { return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
async function readBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > 16384) throw new Error('Request is too large.');
  }
  try { return JSON.parse(body); } catch { throw new Error('Invalid JSON.'); }
}
async function record(type, payload) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const entry = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), ...payload };
  await fs.appendFile(path.join(DATA_DIR, `${type}.jsonl`), JSON.stringify(entry) + '\n', { encoding: 'utf8', mode: 0o600 });
  return entry;
}
function customerFrom(input) {
  const name = clean(input?.name), email = clean(input?.email, 254), address = clean(input?.address, 500);
  if (!name || !validEmail(email) || !address) throw new Error('Please provide a name, valid email, and address.');
  return { name, email, address };
}
async function api(req, res, pathname) {
  if (req.method !== 'POST') return respond(res, 405, { error: 'Method not allowed.' });
  if (!(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) return respond(res, 415, { error: 'JSON is required.' });
  if (req.headers.origin) {
    try {
      const origin = new URL(req.headers.origin);
      if (origin.protocol !== 'http:' || origin.host !== req.headers.host) return respond(res, 403, { error: 'Origin not allowed.' });
    } catch { return respond(res, 403, { error: 'Origin not allowed.' }); }
  }
  try {
    const body = await readBody(req);
    if (pathname === '/api/orders') {
      const customer = customerFrom(body.customer);
      if (!Array.isArray(body.items) || !body.items.length || body.items.length > Object.keys(products).length) throw new Error('Please add products to your cart.');
      const seen = new Set();
      const items = body.items.map(item => {
        const id = String(item.id);
        if (!Object.hasOwn(products, id) || seen.has(id) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) throw new Error('Invalid cart item.');
        seen.add(id);
        return { id, name: products[id].name, quantity: item.quantity, priceCents: products[id].priceCents };
      });
      const totalCents = items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
      const order = await record('orders', { customer, items, totalCents, status: 'received' });
      return respond(res, 201, { id: order.id, totalCents, status: order.status });
    }
    if (pathname === '/api/subscriptions') {
      const email = clean(body.email, 254);
      if (!validEmail(email)) throw new Error('Please enter a valid email address.');
      await record('subscriptions', { email });
      return respond(res, 201, { message: 'Subscription saved.' });
    }
    if (pathname === '/api/samples') {
      const customer = customerFrom(body.customer || body);
      const productId = clean(body.productId, 10);
      if (productId && !Object.hasOwn(products, productId)) throw new Error('Please select a valid wallpaper.');
      const sample = await record('samples', { customer, productId: productId || null, productName: productId ? products[productId].name : null, status: 'received' });
      return respond(res, 201, { id: sample.id, status: sample.status });
    }
    return respond(res, 404, { error: 'Not found.' });
  } catch (err) {
    if (err.code) { console.error('Storage error:', err.code); return respond(res, 500, { error: 'Unable to save your request. Please try again.' }); }
    return respond(res, 400, { error: err.message || 'Invalid request.' });
  }
}
const server = http.createServer(async (req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { return respond(res, 400, { error: 'Invalid URL.' }); }
  if (pathname.startsWith('/api/')) return api(req, res, pathname);
  if (!['GET', 'HEAD'].includes(req.method)) return respond(res, 405, { error: 'Method not allowed.' });
  // Explicit allowlist prevents exposing saved customer information and server files.
  const allowed = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
  if (!['index.html', 'style.css', 'script.js', 'extras.css', 'extras.js'].includes(allowed) && !/^assets\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|svg)$/.test(allowed)) return respond(res, 404, { error: 'Not found.' });
  try {
    const content = await fs.readFile(path.join(ROOT, allowed));
    res.writeHead(200, { 'Content-Type': mime[path.extname(allowed)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch { respond(res, 404, { error: 'Not found.' }); }
});
server.listen(PORT, '127.0.0.1', () => console.log(`Dream Walls Studio running at http://localhost:${PORT}`));



