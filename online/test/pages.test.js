// The pages at one address and the Worker at another, as with Vercel and Cloudflare. A small server here stands in for
// Vercel: it follows the same vercel.json, and like the real one it doesn't pass live connections on.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { serve } from './serve.js';
import { settings } from '../pages/make.mjs';
import { config } from '../pages/worker.mjs';
import { entries } from '../pages/store.mjs';

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url))), WORKER = 8794, PAGES = 'http://localhost:8795', GITHUB = 'http://localhost:8796';
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', mp4: 'video/mp4', jpg: 'image/jpeg' };
/** Follows vercel.json: redirects, then files, then rewrites. */
export const stand = (site, rules) => createServer(async (q, a) => {
  const u = new URL(q.url, PAGES), to = rules.redirects.find(r => r.source === u.pathname); if (to) return a.writeHead(307, { location: to.destination + u.search }).end();
  let file = path.join(site, decodeURIComponent(u.pathname)); if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (existsSync(file)) return a.writeHead(200, { 'content-type': TYPES[path.extname(file).slice(1)] || 'application/octet-stream' }).end(readFileSync(file));
  for (const r of rules.rewrites) { const start = r.source.replace(':path*', ''); if (!u.pathname.startsWith(start)) continue;
    const { host, connection, ...headers } = q.headers, back = await fetch(r.destination.replace(':path*', u.pathname.slice(start.length)) + u.search, { redirect: 'manual', headers: { ...headers, 'x-forwarded-host': host } });
    const out = Object.fromEntries([...back.headers].filter(([k]) => !['content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(k))); return a.writeHead(back.status, out).end(Buffer.from(await back.arrayBuffer())); }
  a.writeHead(404).end();
});

let worker, front, github, site; const asked = [];
before(async () => {
  github = createServer((q, a) => { const u = new URL(q.url, GITHUB); asked.push(u); if (u.pathname === '/login/oauth/authorize') { const to = new URL(u.searchParams.get('redirect_uri')); to.searchParams.set('state', u.searchParams.get('state')); to.searchParams.set('error', 'access_denied'); return a.writeHead(302, { location: to.href }).end(); } a.writeHead(503).end(); });
  await new Promise(r => github.listen(8796, r));
  worker = await serve(WORKER, { GITHUB_CLIENT_ID: 'a', GITHUB_CLIENT_SECRET: 'b', GITHUB_WEB: GITHUB, GITHUB_API: GITHUB }, undefined, config(PAGES, { name: '.wrangler-pages-test.json' }));
  site = mkdtempSync(path.join(tmpdir(), 'pages-')); await promisify(execFile)(process.execPath, [path.join(here, 'pages/copy.mjs'), worker.url, PAGES, site]);
  front = stand(site, settings(worker.url)); await new Promise(r => front.listen(8795, r));
}, { timeout: 60000 });
after(async () => { front?.close(); github?.close(); front?.closeAllConnections(); github?.closeAllConnections(); await worker?.end(); if (site) rmSync(site, { recursive: true, force: true }); rmSync(path.join(here, '.wrangler-pages-test.json'), { force: true }); });

test('the settings are the usual ones, plus the address of the pages', () => {
  const c = JSON.parse(readFileSync(path.join(here, '.wrangler-pages-test.json'), 'utf8')); assert.equal(c.vars.PAGES, PAGES); assert.equal(c.name, 'seven-things');
  assert.deepEqual(c.durable_objects.bindings.map(b => b.class_name), ['Arena', 'Sheet']); assert.deepEqual(c.migrations[0].new_sqlite_classes, ['Arena', 'Sheet']); assert.equal(c.observability.logs.invocation_logs, false);
});
test('every page came over, and knows where the server is', async () => {
  for (const [name, address] of [['first-steps/', worker.url], ['unrideable/', worker.url], ['long-line/web/', worker.url], ['ugly-commits/', '/']]) { const h = await (await fetch(`${PAGES}/${name}`)).text(); assert.ok(h.includes(`<meta name="server" content="${address}">`), name); }
  for (const f of Object.keys(JSON.parse(readFileSync(path.join(here, 'public/files.json'), 'utf8')))) assert.ok(existsSync(path.join(site, f)), f);
});
test('a link shows its picture', async () => {
  for (const name of ['', 'ugly-commits/', 'first-steps/', 'nameville/', 'paper-arcade/', 'unrideable/', 'topfeeder/web/site/', 'long-line/web/']) {
    const at = (await (await fetch(`${PAGES}/${name}`)).text()).match(/property="og:image" content="([^"]+)"/)?.[1]; assert.ok(at?.startsWith(PAGES + '/'), `${name || 'the showcase'}: ${at}`); const r = await fetch(at); assert.equal(r.status, 200, at); assert.match(r.headers.get('content-type'), /^image/);
  }
});
test('an address without its last slash still works', async () => { for (const p of ['/ugly-commits', '/long-line', '/long-line/', '/long-line/web', '/topfeeder', '/topfeeder/web/site', '/nameville']) { const r = await fetch(PAGES + p); assert.equal(r.status, 200, p); assert.match(r.url, /\/$/); } });
test('visiting the Worker itself takes you to the pages', async () => { for (const p of ['/', '/unrideable/?r=abc', '/hub/first-steps.mp4']) { const r = await fetch(worker.url + p, { redirect: 'manual' }); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), PAGES + p); } });
test('signing in never shows the Worker’s address', async () => {
  let at = `${PAGES}/api/github/login?day=${new Date().toISOString().slice(0, 10)}`, cookie = ''; const seen = [at];
  for (let i = 0; i < 6; i++) { const r = await fetch(at, { redirect: 'manual', headers: { cookie } }); if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; const to = r.headers.get('location'); if (!to) break; at = new URL(to, at).href; seen.push(at); }
  assert.equal(at, `${PAGES}/ugly-commits/?sorry=no`); assert.equal(asked[0].searchParams.get('redirect_uri'), `${PAGES}/api/github/callback`); assert.ok(!seen.some(s => decodeURIComponent(s).includes(`:${WORKER}`)), seen.join('\n'));
  assert.deepEqual(await (await fetch(`${PAGES}/api/github/me`)).json(), { signIn: true });
});
test('the races, the boards and the drawing answer from the other address', async () => {
  const r = await fetch(`${worker.url}/api/arena/unrideable/stage`, { headers: { origin: PAGES } }); assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), '*');
  for (const p of ['/api/arena/unrideable/stage?id=0123456789abcdef0123456789abcdef', '/api/sheet']) { const ws = new WebSocket(worker.url.replace('http', 'ws') + p); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error(p)); }); ws.close(); }
});
test('a file that changed on the way isn’t accepted', async () => {
  const liar = createServer((q, a) => a.end(q.url === '/files.json' ? JSON.stringify({ 'a.js': '00' }) : 'x')); await new Promise(r => liar.listen(0, r)); const to = mkdtempSync(path.join(tmpdir(), 'liar-'));
  await assert.rejects(promisify(execFile)(process.execPath, [path.join(here, 'pages/copy.mjs'), `http://localhost:${liar.address().port}`, PAGES, path.join(to, 'site')]), /isn’t what it should be/); liar.closeAllConnections(); liar.close(); rmSync(to, { recursive: true, force: true });
});
test('the files can also come out of a store', async () => {
  const name = '.wrangler-pages-store.json', keep = mkdtempSync(path.join(tmpdir(), 'store-')), to = path.join(keep, 'site'), list = path.join(keep, 'files.json'); let w; config(PAGES, { name, store: '0123456789abcdef0123456789abcdef' }); entries(list);
  try {
    await promisify(execFile)(process.execPath, [path.join(here, 'node_modules/wrangler/bin/wrangler.js'), 'kv', 'bulk', 'put', list, '--binding', 'FILES', '--local', '--persist-to', keep, '--config', name], { cwd: here, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
    w = await serve(8797, {}, keep, name); await promisify(execFile)(process.execPath, [path.join(here, 'pages/copy.mjs'), w.url, PAGES, to]); assert.ok(readFileSync(path.join(to, 'hub/unrideable.mp4')).equals(readFileSync(path.join(here, 'public/hub/unrideable.mp4'))));
    assert.equal((await fetch(w.url + '/', { redirect: 'manual' })).headers.get('location'), PAGES + '/'); assert.equal((await fetch(w.url + '/nope', { headers: { 'x-copying': '1' } })).status, 404);
  } finally { await w?.stop(); rmSync(keep, { recursive: true, force: true }); rmSync(path.join(here, name), { force: true }); }
});
