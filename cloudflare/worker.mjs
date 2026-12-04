import { calculateCart } from './cart.mjs';
import { createPayPalOrder, capturePayPalOrder, createAuthorizePage, getAuthorizeTransaction } from './sandbox-providers.mjs';
import { verifyPayPalCapture, verifyAuthorizeCapture } from './payment-verification.mjs';
import { authenticate, handleAdmin } from './admin.mjs';

const json = (data, status = 200, extra = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra } });
const bad = message => Object.assign(new Error(message), { clientError: true });
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function textField(value, max) {
  if (typeof value !== 'string') throw bad('Please complete the customer details.');
  const result = value.trim();
  if (!result || result.length > max) throw bad('Please complete the customer details.');
  return result;
}
function customerFields(value) {
  const name = textField(value?.name, 120), email = textField(value?.email, 254), address = textField(value?.address, 500);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Please provide a valid email address.');
  return { name, email, address };
}
async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}
function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
async function readJson(request) {
  if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) throw bad('JSON is required.');
  const text = await request.text();
  if (new TextEncoder().encode(text).length > 16384) throw bad('Request is too large.');
  try { return JSON.parse(text); } catch { throw bad('Invalid JSON.'); }
}
function configuredOrigin(env) {
  let url;
  try { url = new URL(env.PUBLIC_ORIGIN); } catch { throw new Error('PUBLIC_ORIGIN is not configured.'); }
  if (url.protocol !== 'https:' || url.origin !== env.PUBLIC_ORIGIN) throw new Error('PUBLIC_ORIGIN must be an HTTPS origin.');
  return url.origin;
}
async function sessionOrder(request, env) {
  const match = (request.headers.get('cookie') || '').match(/(?:^|;\s*)dw_checkout=([0-9a-f]{64})(?:;|$)/);
  if (!match) throw bad('Checkout session expired. Contact the store before retrying a payment.');
  const sessionHash = await digest(match[1]);
  const order = await env.DB.prepare('SELECT * FROM orders WHERE session_hash = ?').bind(sessionHash).first();
  if (!order) throw bad('Checkout session not found.');
  return order;
}
async function getCart(db, items) {
  if (!Array.isArray(items) || !items.length || items.length > 100) throw bad('Please add products to your cart.');
  const ids = items.map(item => item?.variantId);
  if (ids.some(id => typeof id !== 'string' || id.length > 100) || new Set(ids).size !== ids.length) throw bad('Invalid cart items.');
  const placeholders = ids.map(() => '?').join(',');
  const rows = await db.prepare(`SELECT v.id, v.product_id, v.label, v.price_cents, v.active, p.name AS product_name, p.active AS product_active FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id IN (${placeholders})`).bind(...ids).all();
  try { return calculateCart(items, rows.results || []); } catch (error) { throw bad(error.message); }
}
async function startCheckout(request, env) {
  const origin = configuredOrigin(env);
  if (request.headers.get('origin') !== origin) throw bad('Origin not allowed.');
  const body = await readJson(request);
  if (!['paypal', 'authorize'].includes(body?.provider)) throw bad('Choose a payment method.');
  if ((body.provider === 'paypal' && (!env.PAYPAL_CLIENT_ID || !env.PAYPAL_CLIENT_SECRET)) ||
      (body.provider === 'authorize' && (!env.AUTHORIZE_LOGIN_ID || !env.AUTHORIZE_TRANSACTION_KEY))) {
    return json({ error: 'Sandbox checkout is not configured yet. Your cart has been kept.' }, 503);
  }
  const customer = customerFields(body.customer);
  const cart = await getCart(env.DB, body.items);
  const id = crypto.randomUUID();
  const token = randomToken();
  const sessionHash = await digest(token);
  const invoice = id.replaceAll('-', '').slice(0, 20);
  const order = { id, invoice, email: customer.email, totalCents: cart.totalCents };
  const returnUrl = `${origin}/?payment=${body.provider}&result=return`;
  const cancelUrl = `${origin}/?payment=${body.provider}&result=cancel`;
  const statements = [env.DB.prepare('INSERT INTO orders (id, customer_name, customer_email, customer_address, total_cents, currency, provider, session_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, customer.name, customer.email, customer.address, cart.totalCents, cart.currency, body.provider, sessionHash)];
  for (const item of cart.items) statements.push(env.DB.prepare('INSERT INTO order_items (order_id, product_id, variant_id, product_name, variant_label, unit_price_cents, quantity) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, item.productId, item.variantId, item.name, item.variant, item.unitPriceCents, item.quantity));
  await env.DB.batch(statements);
  const payment = body.provider === 'paypal' ? await createPayPalOrder(env, order, returnUrl, cancelUrl) : await createAuthorizePage(env, order, returnUrl, cancelUrl);
  await env.DB.prepare('UPDATE orders SET provider_order_id = ? WHERE id = ?').bind(body.provider === 'paypal' ? payment.remoteId : invoice, id).run();
  return json({ id, ...payment }, 201, { 'Set-Cookie': `dw_checkout=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=86400` });
}
async function verifyCheckout(request, env) {
  if (request.headers.get('origin') !== configuredOrigin(env)) throw bad('Origin not allowed.');
  const body = await readJson(request);
  const order = await sessionOrder(request, env);
  if (order.status === 'paid') return json({ status: 'paid', id: order.id });
  if (order.status !== 'pending' || !order.provider_order_id) throw bad('This order cannot be verified.');
  let transaction;
  if (order.provider === 'paypal') {
    const response = await capturePayPalOrder(env, order.provider_order_id, order.id);
    transaction = verifyPayPalCapture(response, order.provider_order_id, order.id, order.total_cents);
  } else if (order.provider === 'authorize') {
    if (typeof body?.transactionId !== 'string') throw bad('Enter the transaction ID from your receipt.');
    const tx = await getAuthorizeTransaction(env, body.transactionId);
    transaction = verifyAuthorizeCapture(tx, body.transactionId, order.provider_order_id, order.total_cents);
  } else throw bad('Unknown payment provider.');
  await env.DB.prepare("UPDATE orders SET status = 'paid', provider_transaction_id = ? WHERE id = ? AND status = 'pending'").bind(transaction, order.id).run();
  return json({ status: 'paid', id: order.id });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (['dream-walls-cloudflare.dreamwallsca.workers.dev', 'www.dreamwallstudiostore.com'].includes(url.hostname) && env.PUBLIC_ORIGIN === 'https://dreamwallstudiostore.com' && ['GET', 'HEAD'].includes(request.method)) {
        return Response.redirect(`${env.PUBLIC_ORIGIN}${url.pathname}${url.search}`, 301);
      }
      if (url.pathname.startsWith('/admin/api/')) return await handleAdmin(request, env, url.pathname);
      if (url.pathname === '/admin' || url.pathname === '/admin/') {
        if (!await authenticate(request, env)) return new Response('Administrator sign-in is required or has not been configured.', { status: 403, headers: { 'Cache-Control': 'no-store' } });
        return env.ASSETS.fetch(new Request(new URL('/admin.html', request.url)));
      }
      const media = url.pathname.match(/^\/media\/([0-9a-f-]{36})$/);
      if (media && ['GET', 'HEAD'].includes(request.method)) {
        const image = await env.DB.prepare('SELECT content_type, data FROM admin_images WHERE id = ?').bind(media[1]).first();
        if (!image) return new Response('Not found', { status: 404 });
        const bytes = Uint8Array.from(atob(image.data), c => c.charCodeAt(0));
        return new Response(request.method === 'HEAD' ? null : bytes, { headers: { 'Content-Type': image.content_type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable' } });
      }
      if (url.pathname === '/api/catalog' && request.method === 'GET') {
        const products = await env.DB.prepare('SELECT id, slug, name, description, image_url, specifications FROM products WHERE active = 1 ORDER BY id').all();
        const variants = await env.DB.prepare('SELECT id, product_id, label, price_cents FROM product_variants WHERE active = 1 ORDER BY product_id, id').all();
        const images = await env.DB.prepare('SELECT product_id, position, image_url, alt FROM product_images ORDER BY product_id, position').all();
        return json({ products: products.results || [], variants: variants.results || [], images: images.results || [] });
      }
      if (url.pathname === '/api/checkout' && request.method === 'POST') return await startCheckout(request, env);
      if (url.pathname === '/api/checkout/verify' && request.method === 'POST') return await verifyCheckout(request, env);
      if (url.pathname === '/api/subscriptions' && request.method === 'POST') {
        if (request.headers.get('origin') !== configuredOrigin(env)) throw bad('Origin not allowed.');
        const body = await readJson(request), email = textField(body?.email, 254).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Please provide a valid email address.');
        await env.DB.prepare('INSERT INTO subscriptions (email) VALUES (?) ON CONFLICT(email) DO NOTHING').bind(email).run();
        return json({ message: 'Thank you for subscribing.' }, 201);
      }
      if (url.pathname.startsWith('/api/')) return json({ error: 'Not found.' }, 404);
      if (url.pathname === '/robots.txt') return new Response(`User-agent: *\nAllow: /\nSitemap: ${url.origin}/sitemap.xml\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      if (url.pathname === '/sitemap.xml') {
        const products = await env.DB.prepare('SELECT slug FROM products WHERE active = 1 ORDER BY id').all();
        const locations = [url.origin + '/', ...(products.results || []).map(p => `${url.origin}/products/${encodeURIComponent(p.slug)}`)];
        return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locations.map(loc => `<url><loc>${escapeHtml(loc)}</loc></url>`).join('')}</urlset>`, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
      }
      const productPath = url.pathname.match(/^\/products\/([a-z0-9-]+)\/?$/);
      if (productPath && request.method === 'GET' && env.ASSETS) {
        const product = await env.DB.prepare('SELECT id, slug, name, description, image_url, specifications FROM products WHERE active = 1 AND slug = ?').bind(productPath[1]).first();
        if (!product) return new Response('Product not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        const asset = await env.ASSETS.fetch(new Request(new URL('/', request.url)));
        let page = await asset.text();
        const title = `${product.name} | Dream Walls Studio`, description = product.description || `Shop ${product.name} at Dream Walls Studio.`;
        let specs = {};
        try { specs = JSON.parse(product.specifications || '{}'); } catch { /* tolerate a malformed catalog record */ }
        const specList = Object.entries(specs).filter(([, value]) => typeof value === 'string' && value).map(([key, value]) => `<dt>${escapeHtml(key.replaceAll('_', ' '))}</dt><dd>${escapeHtml(value)}</dd>`).join('');
        const image = product.image_url || '/assets/product-placeholder.svg';
        const alt = product.image_url ? product.name : `Image unavailable for ${product.name}`;
        const initialDetail = `<div id="detail" class="section" aria-live="polite"><div class="product-detail"><img src="${escapeHtml(image)}" alt="${escapeHtml(alt)}"><div><h1>${escapeHtml(product.name)}</h1><p>${escapeHtml(description)}</p><dl class="specs">${specList}</dl></div></div></div>`;
        page = page.replace('<title>Dream Walls Studio | Textured Wallpaper</title>', `<title>${escapeHtml(title)}</title><link rel="canonical" href="${escapeHtml(url.origin + '/products/' + product.slug)}">`)
          .replace('<meta name="description" content="Explore textured wallpapers and order a sample from Dream Walls Studio.">', `<meta name="description" content="${escapeHtml(description)}">`)
          .replace(/<section class="hero" id="hero"[^>]*>[\s\S]*?<\/section>/, '<div id="hero" hidden></div>')
          .replace('<div id="detail" class="section" hidden aria-live="polite"></div>', initialDetail);
        return new Response(page, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff' } });
      }
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return new Response('Not found', { status: 404 });
    } catch (error) {
      if (error.clientError) return json({ error: error.message }, 400);
      console.error('Store request failed:', error?.name || 'Error');
      return json({ error: 'The store could not complete the request. Please try again or contact us before retrying a payment.' }, 503);
    }
  }
};
