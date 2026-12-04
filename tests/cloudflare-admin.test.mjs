import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../cloudflare/worker.mjs';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8'));
  return { prepare(sql) { let values = []; return { bind(...args) { values = args; return this; }, async all() { return { results: sqlite.prepare(sql).all(...values) }; }, async first() { return sqlite.prepare(sql).get(...values) ?? null; }, async run() { return sqlite.prepare(sql).run(...values); } }; }, async batch(statements) { sqlite.exec('BEGIN'); try { for (const s of statements) await s.run(); sqlite.exec('COMMIT'); } catch (e) { sqlite.exec('ROLLBACK'); throw e; } } };
}
const enc = x => Buffer.from(JSON.stringify(x)).toString('base64url');
const data = { name:'Ivory Linen', slug:'ivory-linen', description:'A neutral wallpaper.', active:true, specifications:{ color:'Ivory', material:'Vinyl' }, images:['/assets/example.jpg'], variants:[{ label:'Roll', price_cents:12500 }] };
const req = (path, token, method='GET', payload, origin='https://store.example') => new Request('https://store.example' + path, { method, headers: { ...(token ? {'Cf-Access-Jwt-Assertion':token} : {}), ...(payload ? {'Content-Type':'application/json'} : {}), origin }, ...(payload ? { body: JSON.stringify(payload) } : {}) });

test('admin verifies Access signatures and safely manages product lifecycle', async () => {
  const pair = await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5', modulusLength:2048, publicExponent:new Uint8Array([1,0,1]), hash:'SHA-256'}, true, ['sign','verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey); jwk.kid = 'test-key';
  const now = Math.floor(Date.now()/1000), team='https://team.cloudflareaccess.com', aud='store-admin';
  const makeToken = async claims => { const prefix = enc({alg:'RS256',kid:'test-key'})+'.'+enc(claims); const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(prefix)); return prefix+'.'+Buffer.from(signature).toString('base64url'); };
  const token = await makeToken({iss:team,aud:[aud],exp:now+300,nbf:now-1});
  const expired = await makeToken({iss:team,aud:[aud],exp:now-1});
  const wrongAudience = await makeToken({iss:team,aud:['elsewhere'],exp:now+300});
  const env={ DB:database(), PUBLIC_ORIGIN:'https://store.example', ADMIN_ACCESS_TEAM:team, ADMIN_ACCESS_AUD:aud };
  const previous=globalThis.fetch; globalThis.fetch=async url => { assert.equal(url, team+'/cdn-cgi/access/certs'); return Response.json({keys:[jwk]}); };
  try {
    for (const t of [null, expired, wrongAudience, token.slice(0,-3)+'xxx']) assert.equal((await worker.fetch(req('/admin/api/products',t),env)).status,403);
    assert.equal((await worker.fetch(req('/admin/api/products',token),{...env, ADMIN_ACCESS_AUD:''})).status,403);
    assert.equal((await worker.fetch(req('/admin/api/products',token,'POST',data,'https://other.example'),env)).status,403);
    assert.equal((await worker.fetch(req('/admin/api/products',token,'POST',{...data,slug:'bad slug'}),env)).status,400);
    const created=await worker.fetch(req('/admin/api/products',token,'POST',data),env); assert.equal(created.status,201);
    const {id}=await created.json(), listing=await (await worker.fetch(req('/admin/api/products',token),env)).json();
    assert.equal(listing.products[0].name,'Ivory Linen'); assert.equal(listing.variants[0].price_cents,12500);
    const uploadForm = new FormData();
    uploadForm.append('image', new File([Uint8Array.from([0xff,0xd8,0xff,0xe0,0,1,2,3,4,5,6,7])], 'photo.jpg', {type:'image/jpeg'}));
    const upload = await worker.fetch(new Request('https://store.example/admin/api/upload', {method:'POST',headers:{'Cf-Access-Jwt-Assertion':token,origin:'https://store.example'},body:uploadForm}),env);
    assert.equal(upload.status,201);
    const media = await (await worker.fetch(new Request('https://store.example'+(await upload.json()).url),env)).arrayBuffer();
    assert.equal(new Uint8Array(media)[0],0xff);
    const variantId=listing.variants[0].id;
    const updated={...data,name:'Ivory Linen Updated',variants:[{id:variantId,label:'Roll',price_cents:14000}]};
    assert.equal((await worker.fetch(req('/admin/api/products/'+id,token,'PUT',updated),env)).status,200);
    assert.equal((await env.DB.prepare('SELECT price_cents FROM product_variants WHERE id = ?').bind(variantId).first()).price_cents,14000);
    assert.equal((await worker.fetch(req('/admin/api/products/'+id,token,'DELETE'),env)).status,200);
    assert.equal((await env.DB.prepare('SELECT active FROM products WHERE id = ?').bind(id).first()).active,0);
    assert.equal((await worker.fetch(req('/admin/api/products/'+id,token,'PUT',updated),env)).status,200);
    assert.equal((await env.DB.prepare('SELECT active FROM products WHERE id = ?').bind(id).first()).active,1);
  } finally { globalThis.fetch=previous; }
});
