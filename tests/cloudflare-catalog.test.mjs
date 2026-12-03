import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'cloudflare');
test('the imported catalog has 21 unique products, separate variants, and local images', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(join(root, 'schema.sql'), 'utf8'));
  const seed = readFileSync(join(root, 'catalog-seed.sql'), 'utf8');
  assert.doesNotMatch(seed, /^\s*(BEGIN|COMMIT|ROLLBACK)\b/im, 'D1 rejects transaction control statements');
  db.exec(seed);
  const products = db.prepare('SELECT * FROM products ORDER BY id').all();
  assert.equal(products.length, 21);
  assert.equal(new Set(products.map(product => product.slug)).size, 21);
  for (const product of products) {
    const specs = JSON.parse(product.specifications);
    assert.ok(specs.color && specs.collection && specs.material && specs.size && specs.installation);
    const variants = db.prepare('SELECT * FROM product_variants WHERE product_id = ?').all(product.id);
    assert.equal(variants.length, 2);
    assert.ok(variants.some(variant => /sample/i.test(variant.label)));
    assert.ok(variants.some(variant => /roll/i.test(variant.label)));
    assert.ok(variants.every(variant => variant.price_cents > 0));
    const images = db.prepare('SELECT * FROM product_images WHERE product_id = ?').all(product.id);
    assert.equal(images.length, 3);
    for (const image of images) {
      assert.ok(image.alt);
      assert.ok(existsSync(join(root, 'public', image.image_url.replace(/^\//, ''))));
    }
  }
});
