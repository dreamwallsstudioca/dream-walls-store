// Local, in-memory catalog preview; no orders or provider requests are accepted.
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFile, readFileSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from './worker.mjs';
const root = dirname(fileURLToPath(import.meta.url)), publicRoot = resolve(root, 'public');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync(resolve(root, 'schema.sql'), 'utf8'));
sqlite.exec(readFileSync(resolve(root, 'catalog-seed.sql'), 'utf8'));
const db = { prepare(sql) { let values = []; return { bind(...args) { values = args; return this; }, async all() { return { results: sqlite.prepare(sql).all(...values) }; }, async first() { return sqlite.prepare(sql).get(...values) ?? null; } }; } };
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const assets = { fetch(request) { return new Promise(resolveResponse => {
  const pathname = decodeURIComponent(new URL(request.url).pathname), filename = resolve(publicRoot, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!filename.startsWith(publicRoot + sep)) return resolveResponse(new Response('Not found', { status: 404 }));
  readFile(filename, (error, data) => resolveResponse(error ? new Response('Not found', { status: 404 }) : new Response(data, { headers: { 'Content-Type': mime[extname(filename)] || 'application/octet-stream' } })));
}); } };
const server = createServer(async (req, res) => {
  try {
    if (req.method !== 'GET') { res.writeHead(405); res.end('Checkout is disabled in local preview.'); return; }
    const response = await worker.fetch(new Request(`http://127.0.0.1:18765${req.url}`), { DB: db, ASSETS: assets });
    res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(Buffer.from(await response.arrayBuffer()));
  } catch { res.writeHead(500); res.end('Preview error'); }
});
server.listen(18765, '127.0.0.1', () => console.log('Catalog preview: http://127.0.0.1:18765'));
