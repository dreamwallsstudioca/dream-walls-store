import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateCart } from '../cloudflare/cart.mjs';

const variants = [
  { id: 'sample', product_id: 1, product_name: 'Wallpaper', label: 'Sample', price_cents: 60, active: 1, product_active: 1 },
  { id: 'roll', product_id: 1, product_name: 'Wallpaper', label: 'Roll', price_cents: 18000, active: 1, product_active: 1 },
  { id: 'inactive', product_id: 2, product_name: 'Unavailable', label: 'Roll', price_cents: 100, active: 0, product_active: 1 }
];

test('calculates separate sample and roll prices from server data', () => {
  const result = calculateCart([{ variantId: 'sample', quantity: 2, price_cents: 1 }, { variantId: 'roll', quantity: 1 }], variants);
  assert.equal(result.totalCents, 18120);
  assert.equal(result.items[0].unitPriceCents, 60);
});

test('rejects duplicate, unavailable, and invalid quantities', () => {
  for (const items of [
    [{ variantId: 'sample', quantity: 1 }, { variantId: 'sample', quantity: 1 }],
    [{ variantId: 'inactive', quantity: 1 }],
    [{ variantId: 'roll', quantity: 0 }],
    [{ variantId: 'roll', quantity: 100 }],
    [{ variantId: 'roll', quantity: 1.5 }],
    []
  ]) assert.throws(() => calculateCart(items, variants));
});
