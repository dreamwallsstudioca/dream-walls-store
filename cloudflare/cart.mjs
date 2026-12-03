// Price and availability are taken from the server catalog, never the browser.
export function calculateCart(requestedItems, variants) {
  if (!Array.isArray(requestedItems) || requestedItems.length < 1 || requestedItems.length > 100) {
    throw new Error('Please add products to your cart.');
  }
  const available = new Map(variants.filter(v => v.active && v.product_active).map(v => [String(v.id), v]));
  const seen = new Set();
  let totalCents = 0;
  const items = requestedItems.map(item => {
    const id = typeof item?.variantId === 'string' ? item.variantId : '';
    const variant = available.get(id);
    if (!variant || seen.has(id) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99 || !Number.isSafeInteger(variant.price_cents) || variant.price_cents < 0) {
      throw new Error('A cart item is invalid or unavailable.');
    }
    seen.add(id);
    totalCents += variant.price_cents * item.quantity;
    if (!Number.isSafeInteger(totalCents)) throw new Error('Order total is too large.');
    return { variantId: id, productId: variant.product_id, name: variant.product_name, variant: variant.label, unitPriceCents: variant.price_cents, quantity: item.quantity };
  });
  if (totalCents <= 0) throw new Error('The order total must be greater than zero.');
  return { items, totalCents, currency: 'USD' };
}
