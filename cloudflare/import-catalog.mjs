// Imports a curated set of colleague-provided product data for the sandbox.
// Run explicitly, never during checkout or automatically on deployment.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const { products: requested } = JSON.parse(await readFile(join(root, 'catalog-research.json'), 'utf8'));
const source = 'https://www.plainwallpaper.com';
const get = async url => { const response = await fetch(url, { signal: AbortSignal.timeout(30000) }); if (!response.ok) throw new Error(`Request failed (${response.status}): ${url}`); return response; };
const catalog = await (await get(`${source}/products.json?limit=250`)).json();
const decode = value => value.replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
function extractFields(html) {
  const lines = decode((html || '').replace(/<br\s*\/?\s*>|<\/p>/gi, '\n').replace(/<[^>]*>/g, '')).split('\n').map(x => x.trim());
  const fields = {};
  for (const line of lines) {
    const match = line.match(/^(Collection|Size|Pattern Repeat|Material|Color|Pattern name|Washable|Strippable|Wallpaper Type|Suitable for)\s*:\s*(.+)$/i);
    if (match) fields[match[1].toLowerCase().replaceAll(' ', '_')] = match[2];
  }
  if (lines.some(line => /paste-the-wall application/i.test(line))) fields.installation = 'Paste the wall; wallpaper adhesive required.';
  return fields;
}
const sql = value => value == null ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
const imagesDir = join(root, 'public', 'assets', 'products');
await mkdir(imagesDir, { recursive: true });
const products = [], statements = ['-- Sandbox research catalog. Confirm pricing and rights before any real sales.', 'BEGIN TRANSACTION;'];
for (const [index, item] of requested.entries()) {
  const entry = catalog.products.find(p => p.title.toUpperCase().includes(item.code.toUpperCase()));
  if (!entry) throw new Error(`Product ${item.code} not found in source catalog.`);
  const product = await (await get(`${source}/products/${encodeURIComponent(entry.handle)}.js`)).json();
  if (!Array.isArray(product.variants) || !product.variants.length || !product.images?.length) throw new Error(`Product ${item.code} lacks variants or imagery.`);
  const fields = extractFields(product.description);
  if (!fields.collection || !fields.color || !fields.material || !fields.size) throw new Error(`Missing required specifications for ${item.code}.`);
  const slug = entry.handle, id = index + 1, name = product.title;
  const images = [];
  for (const [position, sourceImage] of product.images.slice(0, 3).entries()) {
    const imageUrl = new URL(sourceImage.startsWith('//') ? 'https:' + sourceImage : sourceImage);
    if (imageUrl.protocol !== 'https:' || !['cdn.shopify.com', 'www.plainwallpaper.com'].includes(imageUrl.hostname)) throw new Error(`Unexpected image host for ${item.code}.`);
    imageUrl.searchParams.set('width', '1440');
    const image = await get(imageUrl);
    const type = (image.headers.get('content-type') || '').split(';')[0];
    const extension = ({ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' })[type];
    if (!extension) throw new Error(`Unexpected image type ${type} for ${item.code}.`);
    const bytes = new Uint8Array(await image.arrayBuffer());
    if (!bytes.length || bytes.length > 10_000_000) throw new Error(`Invalid image size for ${item.code}.`);
    const imageName = `${item.code.toLowerCase()}-${position + 1}${extension}`;
    await writeFile(join(imagesDir, imageName), bytes);
    images.push({ position, image_url: `/assets/products/${imageName}`, alt: `${name}, view ${position + 1}` });
  }
  const description = `${fields.color} wallpaper from the ${fields.collection} collection, with a textured finish for interior spaces.`;
  const record = { id, slug, name, description, image_url: images[0].image_url, images, specifications: fields, source_url: `${source}/products/${entry.handle}`, variants: [] };
  statements.push(`INSERT INTO products (id,slug,name,description,image_url,specifications,active) VALUES (${[id,slug,name,description,record.image_url,JSON.stringify(fields),1].map(sql).join(',')}) ON CONFLICT(id) DO UPDATE SET slug=excluded.slug,name=excluded.name,description=excluded.description,image_url=excluded.image_url,specifications=excluded.specifications,active=excluded.active;`);
  for (const image of images) statements.push(`INSERT INTO product_images (product_id,position,image_url,alt) VALUES (${[id,image.position,image.image_url,image.alt].map(sql).join(',')}) ON CONFLICT(product_id,position) DO UPDATE SET image_url=excluded.image_url,alt=excluded.alt;`);
  for (const variant of product.variants) {
    if (!Number.isSafeInteger(variant.price) || variant.price < 0 || !variant.sku) throw new Error(`Invalid variant for ${item.code}.`);
    const v = { id: String(variant.sku), product_id: id, label: variant.title, price_cents: variant.price, active: variant.available ? 1 : 0 };
    record.variants.push(v);
    statements.push(`INSERT INTO product_variants (id,product_id,label,price_cents,active) VALUES (${[v.id,v.product_id,v.label,v.price_cents,v.active].map(sql).join(',')}) ON CONFLICT(id) DO UPDATE SET product_id=excluded.product_id,label=excluded.label,price_cents=excluded.price_cents,active=excluded.active;`);
  }
  products.push(record);
  process.stdout.write(`Imported ${item.code}: ${record.variants.length} variants, ${images.length} images\n`);
}
statements.push('COMMIT;');
await writeFile(join(root, 'catalog-seed.sql'), statements.join('\n') + '\n');
await writeFile(join(root, 'catalog-imported.json'), JSON.stringify({ imported_at: new Date().toISOString(), products }, null, 2) + '\n');
process.stdout.write(`Catalog ready: ${products.length} products. Verify all prices and policies before real sales.\n`);
