// Requires `node cloudflare/preview.mjs` running on localhost. Chrome is used
// without a testing dependency; checkout remains disabled in local preview.
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const executable = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 19233, root = 'http://127.0.0.1:18765';
const browser = spawn(executable, ['--headless', '--disable-gpu', '--no-sandbox', `--remote-debugging-port=${port}`, `--user-data-dir=${join(tmpdir(), `dream-walls-test-${Date.now()}`)}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let tab;
  for (let i = 0; i < 60; i++) {
    try { const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); tab = tabs.find(t => t.type === 'page'); if (tab) break; } catch { /* startup */ }
    await sleep(250);
  }
  if (!tab) throw new Error('Chrome debugging session did not start.');
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let nextId = 0; const pending = new Map();
  socket.onmessage = event => { const message = JSON.parse(event.data); if (!message.id) return; const item = pending.get(message.id); if (!item) return; pending.delete(message.id); message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result); };
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++nextId; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.text); return result.result.value; };
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await call('Page.navigate', { url: root + '/' });
  for (let i = 0; i < 60; i++) { if (await evaluate("document.querySelector('#catalog-status')?.textContent.includes('20 wallpapers')")) break; await sleep(200); }
  assert.equal(await evaluate("document.querySelectorAll('#product-grid .card').length"), 20);
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'Homepage should fit mobile width');
  await evaluate("document.querySelector('#search').value='grasscloth'; document.querySelector('#search').dispatchEvent(new Event('input'))");
  assert.ok(await evaluate("document.querySelectorAll('#product-grid .card').length") < 20, 'Search should filter products');
  await call('Page.navigate', { url: root + '/products/ash-gray-linen-texture-wallpaper-pw3021019' });
  for (let i = 0; i < 60; i++) { if (await evaluate("document.querySelector('#variant')?.options.length === 2")) break; await sleep(200); }
  assert.equal(await evaluate("document.querySelector('#variant')?.options.length"), 2);
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'Product page should fit mobile width');
  assert.equal(await evaluate("document.querySelectorAll('.thumbnails button').length"), 3);
  await evaluate("document.querySelector('#variant').selectedIndex=1; document.querySelector('.product-detail .primary').click()");
  assert.equal(await evaluate("document.querySelector('#cart-dialog').open"), true);
  assert.equal(await evaluate("document.querySelector('#cart-count').textContent"), '1');
  await evaluate("document.querySelector('#cart-dialog').close()");
  const screenshot = await call('Page.captureScreenshot', { format: 'png' });
  const output = join(tmpdir(), 'dream-walls-mobile-verified.png'); await writeFile(output, Buffer.from(screenshot.data, 'base64'));
  console.log(`Mobile browser checks passed. Screenshot: ${output}`);
} finally { socket?.close(); browser.kill(); }
