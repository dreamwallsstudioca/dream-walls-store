const $ = selector => document.querySelector(selector);
const money = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
const state = { products: [], variants: [], images: [], cart: {} };
const storageKey = 'dreamwalls-cloudflare-cart-v1';
try { const saved = JSON.parse(localStorage.getItem(storageKey) || '{}'); if (saved && typeof saved === 'object' && !Array.isArray(saved)) state.cart = saved; } catch { /* storage is optional */ }
const save = () => { try { localStorage.setItem(storageKey, JSON.stringify(state.cart)); } catch { /* storage is optional */ } };
function node(tag, text, className) { const element = document.createElement(tag); if (text !== undefined) element.textContent = text; if (className) element.className = className; return element; }
function details(product) { try { return JSON.parse(product.specifications || '{}'); } catch { return {}; } }
function productVariants(product) { return state.variants.filter(v => v.product_id === product.id); }
function matchesColorGroup(color, group) {
  const value = color.toLowerCase();
  if (group === 'white') return /white|ivory/.test(value);
  if (group === 'beige') return /beige|cream|natural|sand|greige/.test(value);
  if (group === 'light-gray') return /gray|grey|greige/.test(value) && !/dark|charcoal|graphite|ash/.test(value);
  if (group === 'dark-gray') return /dark|charcoal|graphite|ash/.test(value);
  if (group === 'taupe') return /taupe/.test(value);
  return true;
}
function productImage(product) {
  const image = node('img');
  image.src = product.image_url || '/assets/product-placeholder.svg';
  image.alt = product.image_url ? product.name : `Image unavailable for ${product.name}`;
  image.loading = 'lazy';
  return image;
}
function renderCatalog() {
  const search = $('#search').value.trim().toLowerCase(), filter = $('#filter').value, color = $('#color').value;
  const shown = state.products.filter(p => `${p.name} ${p.description} ${p.specifications}`.toLowerCase().includes(search) && (!filter || details(p).collection === filter) && (!color || (color.startsWith('@') ? matchesColorGroup(details(p).color || '', color.slice(1)) : details(p).color === color)));
  const grid = $('#product-grid'); grid.replaceChildren();
  for (const product of shown) {
    const variants = productVariants(product), card = node('article', undefined, 'card'), link = node('a');
    link.href = `/products/${encodeURIComponent(product.slug)}`;
    const title = node('h3', product.name); link.append(productImage(product), title); card.append(link);
    if (variants.length) card.append(node('p', `From ${money(Math.min(...variants.map(v => v.price_cents)))}`));
    grid.append(card);
  }
  $('#catalog-status').textContent = `${shown.length} wallpaper${shown.length === 1 ? '' : 's'} found`;
}
function renderDetail() {
  const match = location.pathname.match(/^\/products\/([^/]+)\/?$/); if (!match) return;
  let slug; try { slug = decodeURIComponent(match[1]); } catch { return; }
  const product = state.products.find(p => p.slug === slug), area = $('#detail'); area.hidden = false; area.replaceChildren(); $('#hero').hidden = true;
  if (!product) { area.append(node('h1', 'Wallpaper not found')); return; }
  document.title = `${product.name} | Dream Walls Studio`;
  const description = document.querySelector('meta[name=description]'); description.content = product.description || `Shop ${product.name} at Dream Walls Studio.`;
  const back = node('a', 'All wallpaper'); back.href = '/#catalog'; area.append(back);
  const wrap = node('div', undefined, 'product-detail'), gallery = node('div'), imageButton = node('button', undefined, 'image-button'); imageButton.type = 'button'; imageButton.setAttribute('aria-label', `Enlarge ${product.name} image`);
  const image = productImage(product); image.loading = 'eager'; imageButton.append(image);
  imageButton.addEventListener('pointermove', event => { if (event.pointerType !== 'mouse') return; const box = imageButton.getBoundingClientRect(); image.style.transformOrigin = `${(event.clientX - box.left) / box.width * 100}% ${(event.clientY - box.top) / box.height * 100}%`; });
  imageButton.addEventListener('click', () => { $('#zoom-image').src = image.src; $('#zoom-image').alt = image.alt; $('#zoom').showModal(); });
  const copy = node('div'); copy.append(node('p', 'DREAM WALLS STUDIO', 'eyebrow'), node('h1', product.name), node('p', product.description));
  const variants = productVariants(product);
  if (variants.length) {
    const label = node('label', 'Size'); label.htmlFor = 'variant'; const select = node('select'); select.id = 'variant';
    for (const variant of variants) { const option = node('option', `${variant.label} — ${money(variant.price_cents)}`); option.value = variant.id; select.append(option); }
    const add = node('button', 'Add to cart', 'primary'); add.type = 'button'; add.addEventListener('click', () => { state.cart[select.value] = Math.min(99, (Number(state.cart[select.value]) || 0) + 1); save(); renderCart(); $('#cart-dialog').showModal(); });
    copy.append(label, select, add);
  } else copy.append(node('p', 'Contact us for availability.'));
  const spec = details(product), list = node('dl', undefined, 'specs');
  for (const [key, value] of Object.entries(spec)) { if (typeof value !== 'string' || !value) continue; list.append(node('dt', key.replaceAll('_', ' ')), node('dd', value)); }
  if (list.children.length) copy.append(list);
  gallery.append(imageButton, node('p', 'Hover to zoom or select the image to enlarge.', 'zoom-help'));
  const images = state.images.filter(item => item.product_id === product.id);
  if (images.length > 1) {
    const thumbs = node('div', undefined, 'thumbnails');
    for (const item of images) { const button = node('button'); button.type = 'button'; button.setAttribute('aria-label', `Show ${item.alt}`); const thumb = node('img'); thumb.src = item.image_url; thumb.alt = ''; thumb.loading = 'lazy'; button.append(thumb); button.addEventListener('click', () => { image.src = item.image_url; image.alt = item.alt; }); thumbs.append(button); }
    gallery.append(thumbs);
  }
  wrap.append(gallery, copy); area.append(wrap);
}
function renderCart() {
  const items = $('#cart-items'); items.replaceChildren(); let count = 0, total = 0;
  for (const [id, quantity] of Object.entries(state.cart)) {
    const variant = state.variants.find(v => v.id === id), product = variant && state.products.find(p => p.id === variant.product_id);
    if (!variant || !product || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) { delete state.cart[id]; continue; }
    count += quantity; total += variant.price_cents * quantity;
    const line = node('div', undefined, 'cart-line'), label = node('div'); label.append(node('strong', product.name), node('div', `${variant.label} · ${money(variant.price_cents)}`));
    const controls = node('div');
    for (const [caption, delta, description] of [['−', -1, 'Remove one'], ['+', 1, 'Add one']]) { const button = node('button', caption); button.type = 'button'; button.setAttribute('aria-label', `${description} ${product.name} ${variant.label}`); button.addEventListener('click', () => { state.cart[id] = Math.max(0, Math.min(99, quantity + delta)); if (!state.cart[id]) delete state.cart[id]; save(); renderCart(); }); controls.append(button); }
    controls.insertBefore(node('span', String(quantity)), controls.lastChild); line.append(label, controls); items.append(line);
  }
  if (!count) items.append(node('p', 'Your cart is empty.'));
  $('#cart-count').textContent = count; $('#open-cart').setAttribute('aria-label', `Open shopping cart, ${count} item${count === 1 ? '' : 's'}`); $('#cart-total').textContent = money(total); $('#checkout-start').disabled = !count; if (!count) $('#checkout-form').hidden = true;
}
async function post(url, data) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Unable to complete your request.'); return result;
}
async function verifyPayment(transactionId) {
  const status = $('#checkout-status'); status.textContent = 'Verifying your test payment…';
  try {
    const result = await post('/api/checkout/verify', { transactionId });
    if (result.status === 'paid') {
      const snapshot = sessionStorage.getItem('dw-checkout-cart');
      if (snapshot && snapshot === JSON.stringify(state.cart)) { state.cart = {}; save(); renderCart(); }
      sessionStorage.removeItem('dw-checkout-cart'); status.textContent = `Test payment verified. Order reference: ${result.id}.`;
    }
  } catch (error) { status.textContent = `${error.message} Your cart is unchanged.`; }
}
$('#open-cart').addEventListener('click', () => $('#cart-dialog').showModal());
$('#close-cart').addEventListener('click', () => $('#cart-dialog').close());
$('#close-zoom').addEventListener('click', () => $('#zoom').close());
$('#checkout-start').addEventListener('click', () => { $('#checkout-form').hidden = false; $('#checkout-form input[name=name]').focus(); });
$('#search').addEventListener('input', renderCatalog); $('#filter').addEventListener('change', renderCatalog); $('#color').addEventListener('change', renderCatalog);
$('#header-search').addEventListener('submit', event => {
  if (location.pathname !== '/') return;
  event.preventDefault(); $('#search').value = $('#header-query').value.trim(); $('#filter').value = ''; $('#color').value = ''; renderCatalog(); $('#catalog').scrollIntoView({ behavior: 'smooth' });
});
const menus = [...document.querySelectorAll('.nav-menu')];
menus.forEach(menu => {
  menu.addEventListener('toggle', () => { if (menu.open) menus.filter(other => other !== menu).forEach(other => { other.open = false; }); });
  menu.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') menu.open = true; });
  menu.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse' && !menu.contains(document.activeElement)) menu.open = false; });
});
document.addEventListener('click', event => { if (!event.target.closest('.nav-menu')) menus.forEach(menu => { menu.open = false; }); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') menus.forEach(menu => { if (menu.open) { menu.open = false; menu.querySelector('summary').focus(); } }); });
$('#newsletter-form').addEventListener('submit', async event => {
  event.preventDefault(); const form = event.currentTarget, status = $('#newsletter-status'), button = form.querySelector('button[type=submit]');
  if (!form.reportValidity()) return;
  button.disabled = true; status.textContent = 'Subscribing…';
  try { const result = await post('/api/subscriptions', { email: $('#newsletter-email').value.trim() }); status.textContent = result.message; form.reset(); }
  catch (error) { status.textContent = error.message || 'Please try again later.'; }
  finally { button.disabled = false; }
});
$('#checkout-form').addEventListener('submit', async event => {
  event.preventDefault(); const form = event.currentTarget, fields = new FormData(form), button = form.querySelector('button[type=submit]'); button.disabled = true;
  $('#checkout-status').textContent = 'Preparing test checkout…';
  try {
    const result = await post('/api/checkout', { provider: fields.get('provider'), customer: { name: fields.get('name'), email: fields.get('email'), address: fields.get('address') }, items: Object.entries(state.cart).map(([variantId, quantity]) => ({ variantId, quantity })) });
    sessionStorage.setItem('dw-checkout-cart', JSON.stringify(state.cart));
    if (fields.get('provider') === 'paypal') {
      const url = new URL(result.approveUrl); if (url.protocol !== 'https:' || !['www.sandbox.paypal.com', 'sandbox.paypal.com'].includes(url.hostname)) throw new Error('Invalid PayPal address.'); location.assign(url.href);
    } else {
      if (result.formUrl !== 'https://test.authorize.net/payment/payment') throw new Error('Invalid Authorize.Net address.');
      const redirect = node('form'); redirect.method = 'POST'; redirect.action = result.formUrl; const token = node('input'); token.type = 'hidden'; token.name = 'token'; token.value = result.token; redirect.append(token); document.body.append(redirect); redirect.submit();
    }
  } catch (error) { $('#checkout-status').textContent = error.message; button.disabled = false; }
});
try {
  const response = await fetch('/api/catalog'); if (!response.ok) throw new Error('The catalog is temporarily unavailable.');
  const catalog = await response.json(); state.products = catalog.products; state.variants = catalog.variants; state.images = catalog.images || [];
  for (const product of state.products) { const option = node('option'); option.value = product.name; $('#suggestions').append(option); }
  const collections = [...new Set(state.products.map(p => details(p).collection).filter(Boolean))].sort();
  for (const collection of collections) { const option = node('option', collection); option.value = collection; $('#filter').append(option); }
  for (const [value, label] of [['white','White tones'],['beige','Beige tones'],['light-gray','Light gray tones'],['dark-gray','Dark gray tones'],['taupe','Taupe tones']]) { const option = node('option', label); option.value = `@${value}`; $('#color').append(option); }
  const colors = [...new Set(state.products.map(p => details(p).color).filter(Boolean))].sort();
  for (const color of colors) { const option = node('option', color); option.value = color; $('#color').append(option); }
  const initial = new URLSearchParams(location.search);
  if (initial.has('q')) { $('#search').value = initial.get('q').slice(0, 200); $('#header-query').value = $('#search').value; }
  if (initial.has('collection')) $('#filter').value = initial.get('collection');
  if (initial.has('color')) $('#color').value = `@${initial.get('color')}`;
  renderCatalog(); renderDetail(); renderCart();
  const params = new URLSearchParams(location.search);
  if (params.get('result') === 'return') {
    $('#cart-dialog').showModal();
    if (params.get('payment') === 'paypal') await verifyPayment('');
    if (params.get('payment') === 'authorize') {
      const label = node('label', 'Transaction ID from your Authorize.Net receipt'); const input = node('input'); input.type = 'text'; label.append(input);
      const button = node('button', 'Verify test payment', 'primary'); button.type = 'button'; button.addEventListener('click', () => verifyPayment(input.value.trim()));
      $('#checkout-status').before(label, button);
    }
    history.replaceState({}, '', location.pathname);
  } else if (params.get('result') === 'cancel') { $('#cart-dialog').showModal(); $('#checkout-status').textContent = 'Test payment cancelled. Your cart is unchanged.'; history.replaceState({}, '', location.pathname); }
} catch { $('#catalog-status').textContent = 'The catalog is temporarily unavailable. Please try again later.'; }
