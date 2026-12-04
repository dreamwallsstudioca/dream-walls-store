const $ = selector => document.querySelector(selector);
const state = { products: [], variants: [], images: [], id: null };
const form = $('#product-form'), dialog = $('#editor');
const el = (tag, text, className) => { const n = document.createElement(tag); if (text != null) n.textContent = text; if (className) n.className = className; return n; };
async function api(url, options = {}) {
  const response = await fetch(url, options);
  let result; try { result = await response.json(); } catch { throw new Error('Please sign in again and retry.'); }
  if (!response.ok) throw new Error(result.error || 'Unable to complete your request.');
  return result;
}
function input(value, label, options = {}) {
  const wrapper = el('label', label), control = el('input');
  Object.assign(control, { value: value || '', ...options }); wrapper.append(control); return wrapper;
}
function removeButton(row) {
  const button = el('button', 'Remove', 'secondary'); button.type = 'button';
  button.addEventListener('click', () => row.remove()); return button;
}
function variantRow(variant = {}) {
  const row = el('div', null, 'row'); row.dataset.id = variant.id || '';
  row.append(input(variant.label, 'Option', { required: true, maxLength: 120 }),
    input(variant.price_cents == null ? '' : (variant.price_cents / 100).toFixed(2), 'Price (USD)', { type: 'number', step: '0.01', min: '0', max: '1000000', required: true }), removeButton(row));
  $('#variants').append(row);
}
function imageRow(url = '') {
  const row = el('div', null, 'row image-row');
  row.append(input(url, 'Image URL', { required: true, maxLength: 1000 }), removeButton(row)); $('#images').append(row);
}
function specRow(key = '', value = '') {
  const row = el('div', null, 'row');
  row.append(input(key, 'Detail name', { placeholder: 'material', required: true, pattern: '[a-z0-9_]+', maxLength: 60 }),
    input(value, 'Value', { maxLength: 1000 }), removeButton(row)); $('#specs').append(row);
}
function render() {
  const container = $('#products'); container.replaceChildren();
  if (!state.products.length) container.append(el('p', 'There are no products yet.'));
  for (const product of state.products) {
    const card = el('article', null, 'product'), img = el('img');
    img.src = product.image_url || '/assets/product-placeholder.svg'; img.alt = product.name; img.loading = 'lazy';
    const status = el('span', product.active ? 'Visible' : 'Archived', product.active ? 'muted' : 'inactive');
    const edit = el('button', 'Edit', 'secondary'); edit.type = 'button'; edit.addEventListener('click', () => open(product));
    const controls = el('div', null, 'controls'); controls.append(edit);
    if (product.active) {
      const archive = el('button', 'Archive', 'secondary'); archive.type = 'button';
      archive.addEventListener('click', async () => {
        if (!confirm('Archive this product? It will be hidden from the store. You can restore it later.')) return;
        try { await api('/admin/api/products/' + product.id, { method: 'DELETE' }); await refresh(); $('#status').textContent = 'Product archived.'; } catch (error) { $('#status').textContent = error.message; }
      }); controls.append(archive);
    }
    card.append(img, el('h3', product.name), status, controls); container.append(card);
  }
}
async function refresh() { Object.assign(state, await api('/admin/api/products')); render(); }
function open(product) {
  state.id = product?.id || null; form.reset(); $('#variants').replaceChildren(); $('#images').replaceChildren(); $('#specs').replaceChildren(); $('#editor-status').textContent = '';
  delete form.elements.slug.dataset.edited;
  $('#editor-title').textContent = product ? 'Edit product' : 'Add product';
  form.elements.name.value = product?.name || ''; form.elements.slug.value = product?.slug || ''; form.elements.description.value = product?.description || ''; form.elements.active.checked = product ? Boolean(product.active) : true;
  const variants = state.variants.filter(v => v.product_id === state.id);
  if (variants.length) variants.forEach(variantRow); else variantRow();
  const images = state.images.filter(v => v.product_id === state.id);
  if (images.length) images.forEach(v => imageRow(v.image_url)); else if (product?.image_url) imageRow(product.image_url);
  let details = {}; try { details = JSON.parse(product?.specifications || '{}'); } catch {}
  for (const [key, value] of Object.entries(details)) if (typeof value === 'string') specRow(key, value);
  dialog.showModal();
}
$('#new-product').addEventListener('click', () => open(null));
$('#close-editor').addEventListener('click', () => dialog.close()); $('#cancel-editor').addEventListener('click', () => dialog.close());
$('#add-variant').addEventListener('click', () => variantRow()); $('#add-image').addEventListener('click', () => imageRow()); $('#add-spec').addEventListener('click', () => specRow());
form.elements.name.addEventListener('input', () => {
  if (state.id || form.elements.slug.dataset.edited === 'yes') return;
  form.elements.slug.value = form.elements.name.value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
});
form.elements.slug.addEventListener('input', () => { form.elements.slug.dataset.edited = 'yes'; });
$('#upload').addEventListener('change', async event => {
  const file = event.target.files[0]; if (!file) return;
  if (file.size > 1000000) { $('#editor-status').textContent = 'Photo is larger than 1 MB. Please choose a smaller file.'; event.target.value = ''; return; }
  const data = new FormData(); data.append('image', file); $('#editor-status').textContent = 'Uploading photo…';
  try { const result = await api('/admin/api/upload', { method: 'POST', body: data }); imageRow(result.url); $('#editor-status').textContent = 'Photo uploaded.'; }
  catch (error) { $('#editor-status').textContent = error.message; }
  finally { event.target.value = ''; }
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  const variants = [...$('#variants').children].map(row => { const inputs = row.querySelectorAll('input'); return { id: row.dataset.id, label: inputs[0].value, price_cents: Math.round(Number(inputs[1].value) * 100) }; });
  const images = [...$('#images').querySelectorAll('input')].map(i => i.value);
  const specifications = {};
  for (const row of $('#specs').children) { const inputs = row.querySelectorAll('input'); if (Object.hasOwn(specifications, inputs[0].value)) { $('#editor-status').textContent = 'Detail names must be unique.'; return; } specifications[inputs[0].value] = inputs[1].value; }
  const data = { name: form.elements.name.value, slug: form.elements.slug.value, description: form.elements.description.value, active: form.elements.active.checked, variants, images, specifications };
  const button = form.querySelector('[type=submit]'); button.disabled = true; $('#editor-status').textContent = 'Saving…';
  try {
    const result = await api('/admin/api/products' + (state.id ? '/' + state.id : ''), { method: state.id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    await refresh(); dialog.close(); $('#status').replaceChildren(document.createTextNode('Product saved. '));
    const link = el('a', 'View product'); link.href = '/products/' + encodeURIComponent(result.slug); $('#status').append(link);
  } catch (error) { $('#editor-status').textContent = error.message; }
  finally { button.disabled = false; }
});
refresh().catch(error => { $('#status').textContent = error.message; });
