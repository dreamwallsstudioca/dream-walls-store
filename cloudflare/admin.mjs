// All administrative requests fail closed until Cloudflare Access is configured.
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
const invalid = message => Object.assign(new Error(message), { status: 400 });
const decode = value => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const parsed = value => JSON.parse(new TextDecoder().decode(decode(value)));

export async function authenticate(request, env) {
  try {
    const team = env.ADMIN_ACCESS_TEAM, audience = env.ADMIN_ACCESS_AUD;
    if (!team || !audience || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(team)) return false;
    const token = request.headers.get('Cf-Access-Jwt-Assertion') || '';
    if (token.length > 12000) return false;
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const header = parsed(parts[0]), claims = parsed(parts[1]), now = Math.floor(Date.now() / 1000);
    if (header.alg !== 'RS256' || !header.kid || claims.iss !== team || !Array.isArray(claims.aud) || !claims.aud.includes(audience) || !Number.isFinite(claims.exp) || claims.exp <= now || (claims.nbf != null && (!Number.isFinite(claims.nbf) || claims.nbf > now))) return false;
    const response = await fetch(team + '/cdn-cgi/access/certs');
    if (!response.ok) return false;
    const { keys } = await response.json(), jwk = keys?.find(key => key.kid === header.kid && key.kty === 'RSA');
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  } catch { return false; }
}

const field = (value, name, max, required = false) => {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw invalid('Please check ' + name + '.');
  return value.trim();
};
function imageUrl(value) {
  const url = field(value, 'image URL', 1000, true);
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  try { if (new URL(url).protocol === 'https:') return url; } catch { /* invalid URL */ }
  throw invalid('Images must use an HTTPS address or a local path.');
}
async function body(request) {
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw invalid('JSON is required.');
  const text = await request.text();
  if (text.length > 50000) throw invalid('Product data is too large.');
  try { return JSON.parse(text); } catch { throw invalid('Invalid product data.'); }
}
function validate(data) {
  const name = field(data.name, 'name', 200, true), slug = field(data.slug, 'URL', 200, true);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw invalid('The URL may contain lowercase letters, numbers and hyphens.');
  const description = field(data.description || '', 'description', 5000);
  if (!data.specifications || typeof data.specifications !== 'object' || Array.isArray(data.specifications) || Object.keys(data.specifications).length > 30) throw invalid('Please check product details.');
  const specifications = {};
  for (const [k, v] of Object.entries(data.specifications)) {
    if (!/^[a-z0-9_]{1,60}$/.test(k)) throw invalid('Detail names can contain lowercase letters, numbers and underscores.');
    specifications[k] = field(v, 'product detail', 1000);
  }
  if (!Array.isArray(data.images) || data.images.length > 12) throw invalid('Add up to 12 images.');
  const images = data.images.map(imageUrl);
  if (!Array.isArray(data.variants) || !data.variants.length || data.variants.length > 20) throw invalid('Add at least one size and price.');
  const variants = data.variants.map(v => {
    const id = v.id ? field(v.id, 'variant', 100, true) : crypto.randomUUID();
    const label = field(v.label, 'variant name', 120, true), price = v.price_cents;
    if (!Number.isSafeInteger(price) || price < 0 || price > 100000000) throw invalid('Please enter a valid price.');
    return { id, label, price };
  });
  if (new Set(variants.map(v => v.id)).size !== variants.length) throw invalid('Duplicate variants.');
  return { name, slug, description, specifications, images, variants, active: data.active ? 1 : 0 };
}
async function list(db) {
  const [products, variants, images] = await Promise.all([
    db.prepare('SELECT * FROM products ORDER BY id DESC').all(),
    db.prepare('SELECT * FROM product_variants WHERE active = 1 ORDER BY product_id, id').all(),
    db.prepare('SELECT * FROM product_images ORDER BY product_id, position').all()
  ]);
  return { products: products.results, variants: variants.results, images: images.results };
}
export async function handleAdmin(request, env, path) {
  if (!await authenticate(request, env)) return json({ error: 'Administrator sign-in is required or has not been configured.' }, 403);
  if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('origin') !== env.PUBLIC_ORIGIN) return json({ error: 'Origin not allowed.' }, 403);
  try {
    if (path === '/admin/api/products' && request.method === 'GET') return json(await list(env.DB));
    if (path === '/admin/api/upload' && request.method === 'POST') {
      const length = Number(request.headers.get('content-length'));
      if (length && length > 1100000) throw invalid('Choose an image up to 1 MB.');
      const file = (await request.formData()).get('image');
      if (!(file instanceof File) || file.size < 12 || file.size > 1000000) throw invalid('Choose a JPG, PNG, or WebP image up to 1 MB.');
      const bytes = new Uint8Array(await file.arrayBuffer()), hex = Array.from(bytes.slice(0, 12), x => x.toString(16).padStart(2, '0')).join('');
      const type = hex.startsWith('ffd8ff') ? 'image/jpeg' : hex.startsWith('89504e470d0a1a0a') ? 'image/png' : hex.startsWith('52494646') && hex.slice(16, 24) === '57454250' ? 'image/webp' : '';
      if (!type) throw invalid('Choose a JPG, PNG, or WebP image.');
      let binary = ''; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const id = crypto.randomUUID();
      await env.DB.prepare('INSERT INTO admin_images (id, content_type, data) VALUES (?, ?, ?)').bind(id, type, btoa(binary)).run();
      return json({ url: '/media/' + id }, 201);
    }
    const match = path.match(/^\/admin\/api\/products(?:\/(\d+))?$/);
    if (match && ((request.method === 'POST' && !match[1]) || (request.method === 'PUT' && match[1]))) {
      const data = validate(await body(request)), id = match[1] ? Number(match[1]) : Number(BigInt('0x' + crypto.randomUUID().replaceAll('-', '').slice(0, 12)));
      if (match[1] && !await env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(id).first()) return json({ error: 'Product not found.' }, 404);
      const duplicate = await env.DB.prepare('SELECT id FROM products WHERE slug = ? AND id != ?').bind(data.slug, id).first();
      if (duplicate) throw invalid('This product URL is already in use.');
      for (const variant of data.variants) {
        const existing = await env.DB.prepare('SELECT product_id FROM product_variants WHERE id = ?').bind(variant.id).first();
        if (existing && existing.product_id !== id) throw invalid('A variant belongs to a different product.');
      }
      const db = env.DB, statements = [
        db.prepare('INSERT INTO products (id, slug, name, description, image_url, specifications, active) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET slug=excluded.slug, name=excluded.name, description=excluded.description, image_url=excluded.image_url, specifications=excluded.specifications, active=excluded.active').bind(id, data.slug, data.name, data.description, data.images[0] || '', JSON.stringify(data.specifications), data.active),
        db.prepare('UPDATE product_variants SET active = 0 WHERE product_id = ?').bind(id),
        db.prepare('DELETE FROM product_images WHERE product_id = ?').bind(id)
      ];
      for (const v of data.variants) statements.push(db.prepare('INSERT INTO product_variants (id, product_id, label, price_cents, active) VALUES (?, ?, ?, ?, 1) ON CONFLICT(id) DO UPDATE SET label=excluded.label, price_cents=excluded.price_cents, active=1').bind(v.id, id, v.label, v.price));
      data.images.forEach((url, i) => statements.push(db.prepare('INSERT INTO product_images (product_id, position, image_url, alt) VALUES (?, ?, ?, ?)').bind(id, i, url, data.name + ' image ' + (i + 1))));
      await db.batch(statements);
      return json({ id, slug: data.slug }, match[1] ? 200 : 201);
    }
    if (match?.[1] && request.method === 'DELETE') {
      await env.DB.prepare('UPDATE products SET active = 0 WHERE id = ?').bind(Number(match[1])).run();
      return json({ message: 'Product archived.' });
    }
    return json({ error: 'Not found.' }, 404);
  } catch (error) {
    if (error.status === 400) return json({ error: error.message }, 400);
    console.error('Admin request failed:', error?.name);
    return json({ error: 'Could not save your changes. Please try again.' }, 503);
  }
}
