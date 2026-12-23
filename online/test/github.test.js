// Ugly Commits' part of the Worker, against a GitHub made here: nobody's account is touched
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url))), PORT = 8791, ME = `http://localhost:${PORT}`;
// the Worker is built with the page's own files, so they have to be there, and be the latest
const copy = path.join(here, 'public/ugly-commits/js'), page = path.join(here, '../ugly-commits/js'), fresh = f => existsSync(path.join(copy, f)) && readFileSync(path.join(copy, f), 'utf8') === readFileSync(path.join(page, f), 'utf8');
if (!['data.js', 'github.js'].every(fresh)) execFileSync(process.execPath, ['build.mjs'], { cwd: here, stdio: 'ignore' });
const { squares, signIn, signedIn, mine } = await import('../src/github.js'), { unpack, first } = await import('../public/ugly-commits/js/data.js');

const TODAY = new Date().toISOString().slice(0, 10), later = (d, k) => new Date(Date.parse(d) + k * 864e5).toISOString().slice(0, 10);
const ID = 'client-1', SECRET = 'a+secret/with:odd=chars';
/** A GitHub: what it answers next is in `mood`, and what it was asked is in `asked`. */
const hub = { mood: '', asked: [], codes: new Map(), tokens: new Map(), grants: new Set() };
const PEOPLE = { ada: { [later(TODAY, -3)]: 11, [later(TODAY, -2)]: 1, [first(TODAY)]: 1234 }, nobody: {} };
const html = days => { let td = '', tips = ''; for (let d = first(TODAY), i = 0; d <= TODAY; d = later(d, 1), i++) { const n = days[d] || 0; td += `<td tabindex="0" data-ix="${Math.floor(i / 7)}" style="width: 10px" data-date="${d}" id="contribution-day-component-${i % 7}-${Math.floor(i / 7)}" data-level="${Math.min(4, n)}" role="gridcell" class="ContributionCalendar-day"></td>\n`; tips += `<tool-tip id="tool-tip-${i}" for="contribution-day-component-${i % 7}-${Math.floor(i / 7)}" popover="manual" class="sr-only position-absolute">${n ? n.toLocaleString('en') : 'No'} contribution${n === 1 ? '' : 's'} on a day.</tool-tip>\n`; } return `<div><h2>1,246 contributions in the last year</h2><table><tbody><tr>${td}</tr></tbody></table>${tips}</div>`; };
const server = createServer(async (q, a) => {
  let body = ''; for await (const c of q) body += c; const u = new URL(q.url, 'http://x'), say = (code, o, h = {}) => { a.writeHead(code, { 'content-type': 'application/json', ...h }); a.end(typeof o === 'string' ? o : JSON.stringify(o)); }, basic = 'Basic ' + Buffer.from(`${ID}:${SECRET}`).toString('base64');
  hub.asked.push({ what: `${q.method} ${u.pathname}`, body, auth: q.headers.authorization }); if (hub.mood === 'down') return say(503, 'Unicorn!'); if (hub.mood === 'gone') return q.socket.destroy();
  if (u.pathname === '/login/oauth/authorize') {
    const p = Object.fromEntries(u.searchParams); assert.equal(p.client_id, ID); const to = new URL(p.redirect_uri); to.searchParams.set('state', p.state); if (hub.mood === 'no') { to.searchParams.set('error', 'access_denied'); to.searchParams.set('error_description', 'The user has denied your application access.'); }
    else { const code = 'code' + hub.asked.length; hub.codes.set(code, p); to.searchParams.set('code', code); } return say(302, '', { location: to.href });
  }
  if (u.pathname === '/login/oauth/access_token') {
    const p = JSON.parse(body), c = hub.codes.get(p.code); hub.codes.delete(p.code); if (p.client_secret !== SECRET) return say(200, { error: 'incorrect_client_credentials' });
    if (!c || c.redirect_uri !== p.redirect_uri || c.code_challenge_method !== 'S256' || createHash('sha256').update(p.code_verifier).digest('base64url') !== c.code_challenge) return say(200, { error: 'bad_verification_code' });
    const t = 'gho_' + p.code; hub.tokens.set(t, c.scope); hub.grants.add('ada'); return say(200, { access_token: t, token_type: 'bearer', scope: c.scope, refresh_token: 'ghr_x', expires_in: 28800 });
  }
  if (u.pathname === '/graphql') {
    const t = q.headers.authorization?.replace('Bearer ', ''); if (!hub.tokens.has(t)) return say(401, { message: 'Bad credentials' }); if (!q.headers['user-agent']) return say(403, 'no user agent'); if (hub.mood === 'no calendar') return say(200, { errors: [{ message: 'Something went wrong' }] });
    const [a1, a2, b1, b2] = JSON.parse(body).query.match(/\d{4}-\d\d-\d\dT[\d:]+Z/g), secret = hub.tokens.get(t).split(' ').includes('read:user'), days = hub.mood === 'idle' ? {} : PEOPLE.ada;
    const part = (x, y) => { assert.ok(Date.parse(y) - Date.parse(x) <= 365 * 864e5, 'more than a year'); const l = []; for (let d = x.slice(0, 10); d <= y.slice(0, 10); d = later(d, 1)) l.push({ date: d, contributionCount: (days[d] || 0) + (secret && days[d] ? 1 : 0) }); return { hasAnyRestrictedContributions: false, contributionCalendar: { weeks: [{ contributionDays: l }] } }; };
    return say(200, { data: { viewer: { login: 'Ada-L', a: part(a1, a2), b: part(b1, b2) } } });
  }
  const app = u.pathname.match(/^\/applications\/client-1\/(grant|token)$/); if (app && q.method === 'DELETE') {
    if (q.headers.authorization !== basic) return say(401, {}); if (hub.mood === 'keeps it' || !hub.tokens.has(JSON.parse(body).access_token)) return say(422, {}); hub.tokens.delete(JSON.parse(body).access_token); if (app[1] === 'grant') hub.grants.delete('ada'); a.writeHead(204); return a.end();
  }
  const who = u.pathname.match(/^\/users\/([^/]+)\/contributions$/)?.[1].toLowerCase(); if (who) return who === 'hidden' ? say(200, '<div>This user’s activity is private.</div>', { 'content-type': 'text/html' }) : PEOPLE[who] ? say(200, html(PEOPLE[who]), { 'content-type': 'text/html' }) : say(404, 'Not Found');
  say(404, {});
});

let dev, tmp; const asked = what => hub.asked.filter(x => x.what === what);
before(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const G = `http://127.0.0.1:${server.address().port}`; tmp = mkdtempSync(path.join(tmpdir(), 'ugly-worker-'));
  const vars = { GITHUB_CLIENT_ID: ID, GITHUB_CLIENT_SECRET: SECRET, GITHUB_WEB: G, GITHUB_API: G }; let log = '';
  dev = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', PORT, '--inspector-port', '0', '--persist-to', tmp, '--show-interactive-dev-session=false', ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])].map(String), { cwd: here, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_PROXY: '*', no_proxy: '*' } });
  for (const s of [dev.stdout, dev.stderr]) s.on('data', d => { log += d; });
  for (let i = 0; ; i++) { try { if ((await fetch(ME + '/api/github/me')).ok) break; } catch {} if (i > 240 || dev.exitCode !== null) throw new Error('wrangler dev did not start:\n' + log); await new Promise(r => setTimeout(r, 250)); }
}, { timeout: 90000 });
after(async () => { if (dev && dev.exitCode === null) { dev.kill('SIGTERM'); await new Promise(r => { dev.once('close', r); setTimeout(r, 5000); }); } server.closeAllConnections(); server.close(); if (tmp) rmSync(tmp, { recursive: true, force: true }); });

/** Clicks through, as a browser would. Gives back where it ends and the cookie on the way. */
async function click({ day = TODAY, cookie, tamper = u => u } = {}) {
  const a = await fetch(`${ME}/api/github/login?day=${day}`, { redirect: 'manual' }); assert.equal(a.status, 302); const set = a.headers.get('set-cookie'), to = new URL(a.headers.get('location'));
  const b = await fetch(to, { redirect: 'manual' }), back = tamper(b.headers.get('location')); const c = await fetch(back, { redirect: 'manual', headers: { cookie: cookie ?? 'other=1; ' + set.split(';')[0] } });
  return { set, to, back, status: c.status, at: c.headers.get('location'), cleared: c.headers.get('set-cookie'), headers: c.headers, text: await c.text() };
}
const set = mood => { hub.mood = mood; hub.asked.length = 0; };

test('signing in brings back a year with private work in it, and leaves nothing behind', async () => {
  set(''); const r = await click(); assert.deepEqual(await (await fetch(ME + '/api/github/me')).json(), { signIn: true });
  assert.equal(r.to.pathname, '/login/oauth/authorize'); assert.deepEqual([r.to.searchParams.get('scope'), r.to.searchParams.get('redirect_uri')], ['read:user', ME + '/api/github/callback']); assert.ok(r.to.searchParams.get('state').length > 40);
  for (const x of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=600']) assert.ok(r.set.includes(x), x); assert.match(r.set, /^__Host-/); assert.match(r.cleared, /^__Host-ugly=;.*Max-Age=0/);
  assert.equal(r.status, 302); assert.match(r.at, /^\/ugly-commits\/\?mine#u10/); const y = unpack(r.at.split('#')[1]).year; assert.deepEqual([y.who, y.end, y.total], ['Ada-L', TODAY, 12 + 2 + 1235]);
  assert.deepEqual([hub.tokens.size, hub.grants.size], [0, 0], 'the permission is gone'); assert.equal(asked('DELETE /applications/client-1/grant').length, 1); assert.equal(r.headers.get('cache-control'), 'no-store'); assert.ok(!(r.at + r.text + r.cleared).includes('gho_'));
  const html = await (await fetch(new URL(r.at, ME))).text(); assert.match(html, /<title>Ugly Commits<\/title>/);
});

test('the day is the one where you are', async () => {
  set(''); for (const [day, want] of [[later(TODAY, 1), later(TODAY, 1)], [later(TODAY, -1), later(TODAY, -1)], ['1999-01-01', TODAY], ['x.y;z', TODAY], ['', TODAY]]) assert.equal(unpack((await click({ day: encodeURIComponent(day) })).at.split('#')[1]).year.end, want, day);
});

test('saying no, being late, and somebody else’s link', async () => {
  set('no'); assert.equal((await click()).at, '/ugly-commits/?sorry=no'); assert.equal(asked('POST /login/oauth/access_token').length, 0);
  set(''); for (const o of [{ cookie: '' }, { cookie: '__Host-ugly=someone.else.' + TODAY }, { cookie: '__Host-ugly=' }, { tamper: u => u.replace(/state=[^&]*/, 'state=mine') }, { tamper: u => u.replace(/state=[^&]*/, 'state=') }, { tamper: u => u.replace(/code=[^&]*/, '') }]) assert.equal((await click(o)).at, '/ugly-commits/?sorry=late', JSON.stringify(o));
  assert.equal(asked('POST /login/oauth/access_token').length, 0); assert.equal((await click({ tamper: u => u.replace(/code=[^&]*/, 'code=old') })).at, '/ugly-commits/?sorry=late');
  assert.equal((await click({ tamper: u => u.replace(/code=[^&]*/, 'error=application_suspended') })).at, '/ugly-commits/?sorry=down'); assert.equal((await fetch(ME + '/api/github/callback', { redirect: 'manual' })).headers.get('location'), '/ugly-commits/?sorry=late');
});

test('trouble at GitHub ends on the page, and the permission still goes back', async () => {
  set('no calendar'); assert.equal((await click()).at, '/ugly-commits/?sorry=down'); assert.equal(hub.tokens.size, 0); set('idle'); assert.equal((await click()).at, '/ugly-commits/?sorry=none'); assert.equal(hub.tokens.size, 0);
  for (const mood of ['down', 'gone']) { set(''); const r = await click({ tamper: u => { hub.mood = mood; return u; } }); assert.deepEqual([r.status, r.at], [302, '/ugly-commits/?sorry=down']); }
  set('keeps it'); const r = await click(); assert.match(r.at, /^\/ugly-commits\/\?mine&kept#u10/); assert.equal(asked('DELETE /applications/client-1/grant').length + asked('DELETE /applications/client-1/token').length, 3); hub.tokens.clear();
});

test('anybody’s public year, by name', async () => {
  set(''); const get = async n => { const r = await fetch(`${ME}/api/github/user/${n}`); return [r.status, await r.json(), r.headers]; };
  const [status, body, h] = await get('ada'); assert.equal(status, 200); assert.deepEqual(body, { days: PEOPLE.ada }); assert.equal(h.get('access-control-allow-origin'), '*'); assert.match(h.get('cache-control'), /s-maxage=3600/);
  assert.deepEqual((await get('ADA'))[1], body); assert.equal(asked('GET /users/ada/contributions').length + asked('GET /users/ADA/contributions').length, 1, 'the second one comes from the cache');
  assert.deepEqual((await get('nobody')).slice(0, 2), [200, { days: {} }]); assert.deepEqual((await get('who-is-this')).slice(0, 2), [404, { error: 'GitHub doesn’t know anybody called who-is-this.' }]); assert.deepEqual((await get('hidden')).slice(0, 2), [404, { error: 'GitHub isn’t showing any contributions for hidden.' }]);
  hub.asked.length = 0; for (const n of ['a%2Fb', 'a%20b', '..%2f..%2flogin', '%E0%A4%A', 'zo%C3%AB', 'a'.repeat(40), 'a%3Ftab=1', '%00', 'a_b']) assert.deepEqual((await get(n)).slice(0, 2), [400, { error: 'That doesn’t look like a GitHub name.' }], n); assert.equal(hub.asked.length, 0);
  assert.equal((await fetch(ME + '/api/github/user/ada', { method: 'POST' })).status, 405);
  // no answer isn't remembered
  for (const mood of ['down', 'gone']) { set(mood); assert.deepEqual((await get('bob')).slice(0, 2), [502, { error: 'GitHub isn’t answering. Try again in a minute.' }]); } PEOPLE.bob = { [TODAY]: 2 }; set(''); assert.deepEqual((await get('bob'))[1], { days: { [TODAY]: 2 } });
});

test('the squares are read by their numbers', () => {
  const cell = (tag, tip) => `<td data-date="2026-05-01" id="c1" ${tag}></td>${tip ? `<tool-tip for="c1">${tip}</tool-tip>` : ''}`;
  assert.deepEqual(squares(cell('data-level="1"', '12 contributions on May 1st.')), { '2026-05-01': 12 }); assert.deepEqual(squares(cell('data-level="4"', '\n  1,234 contributions on May 1st.')), { '2026-05-01': 1234 }); assert.deepEqual(squares(cell('data-level="0"', 'No contributions on May 1st.')), {});
  assert.deepEqual(squares(`<tool-tip class='x' for='c9'>3 contributions</tool-tip><td class="x" id='c9' data-level='2' data-date='2026-05-02'>`), { '2026-05-02': 3 }); assert.deepEqual(squares('<rect data-count="7" data-date="2026-05-03" data-level="3"/>'), { '2026-05-03': 7 });
  assert.equal(squares('<html>something else</html>'), null); assert.throws(() => squares(cell('data-level="3"', 'Lots on May 1st.'))); assert.throws(() => squares(cell('data-level="3"')));
});

test('without the secrets, signing in isn’t offered', async () => {
  const ask = (f, env) => f(new Request(ME + '/api/github/x?code=1&state=1'), env); for (const env of [{}, { GITHUB_CLIENT_ID: ID }, { GITHUB_CLIENT_SECRET: SECRET }]) { assert.deepEqual(await (await ask(mine, env)).json(), { signIn: false }); for (const f of [signIn, signedIn]) assert.equal((await ask(f, env)).headers.get('location'), '/ugly-commits/?sorry=off'); }
  const r = await ask(signIn, { GITHUB_CLIENT_ID: ID, GITHUB_CLIENT_SECRET: SECRET }); assert.match(r.headers.get('location'), /^https:\/\/github\.com\/login\/oauth\/authorize\?/, 'the real one, unless a test says otherwise');
});
