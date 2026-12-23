import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, wait } from './serve.js';
import { tidyName } from '../src/names.js';
import { CREATURES } from '../src/house.js';
import { SAMPLES } from '../public/unrideable/js/samples.js';
import { pack, unpack } from '../public/unrideable/js/share.js';
import { simulate } from '../public/unrideable/js/physics.js';
import { ZOO } from '../public/first-steps/js/zoo.js';
import { pack as creature, unpack as uncreature } from '../public/first-steps/js/share.js';
import { buildBody } from '../public/first-steps/js/body.js';
import { attempt, GENES } from '../public/first-steps/js/world.js';

const PORT = 8793; let S; const VARS = { ADMIN_KEY: 'sesame', GATHER: 3000 }; before(async () => { S = await serve(PORT, VARS); }); after(() => S.end());
const id = n => (n + '0'.repeat(32)).slice(0, 32), url = (where, room) => `${S.url}/api/arena/${where}${room ? '/' + room : ''}`;
const send = async (where, body, ip = '10.0.0.' + Math.floor(Math.random() * 250)) => { const r = await fetch(url(where), { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'cf-connecting-ip': ip } }); return { status: r.status, ...(await r.json()) }; };
const nudge = (d, by) => pack({ ...d, saddle: { x: d.saddle.x + by, y: d.saddle.y - by } }), bike = by => nudge(SAMPLES.proper, by);
/** Somebody with a page open. */
function visitor(where, who, ip = '10.1.0.1') {
  const ws = new WebSocket(url(where).replace('http', 'ws') + `?id=${id(who)}`, { headers: { 'cf-connecting-ip': ip } }), heard = []; ws.onmessage = e => heard.push(e.data === 'pong' ? 'pong' : JSON.parse(e.data));
  return { ws, heard, say: m => ws.send(JSON.stringify(m)), async hear(t, ms = 22_000) { for (const end = Date.now() + ms; Date.now() < end; await wait(40)) { const m = heard.find(x => x.t === t); if (m) { heard.splice(heard.indexOf(m), 1); return m; } } throw new Error(`${who} never heard “${t}”, only ${heard.map(m => m.t)}`); } };
}

test('a score is what the server saw, not what the page says', async () => {
  const code = bike(6), mine = simulate(unpack(code), 'pave').result, r = await send('unrideable/pave', { id: id('anna'), name: 'Anna', code, metres: 9999, time: 1, won: true, score: 1e9 });
  assert.equal(r.status, 200); assert.equal(r.metres, Math.floor(mine.metres * 100) / 100); assert.equal(r.won, mine.won); assert.equal(r.rank, 1);
  const c = creature({ ...ZOO.dog, strokes: [...ZOO.dog.strokes, { c: 2, w: 20, p: [200, 200, 240, 210] }], world: 'grass', genes: Array.from({ length: GENES }, (_, i) => Math.sin(i * 2.1) * 1.4) }), d = uncreature(c), far = attempt(buildBody(d.strokes), d.genes, 'ice').far, w = await send('first-steps/ice', { id: id('anna'), name: 'Anna', code: c });
  if (far > 0.05) assert.equal(w.metres, Math.floor(far * 100) / 100); else assert.equal(w.status, 422);
});

test('only your best counts, and one place each', async () => {
  const good = await send('unrideable/scale', { id: id('bea'), name: 'Bea', code: bike(3) }), bad = await send('unrideable/scale', { id: id('bea'), name: 'Bea B', code: nudge(SAMPLES.noodle, 4) }); assert.ok(good.won && !bad.won && !bad.improved && bad.rank === 1);
  const { board, week, total } = await (await fetch(url('unrideable/scale'))).json(); assert.equal(total, 1); assert.equal(board.length, 1); assert.equal(week.length, 1); assert.equal(board[0].name, 'Bea B', 'a new name shows even if the ride was worse'); assert.ok(!JSON.stringify(board).includes(id('bea')), 'the secret id stays secret');
});

test('ours don’t count, and neither do copies', async () => {
  assert.equal((await send('unrideable/porto', { id: id('cee'), name: 'Cee', code: pack(SAMPLES.proper) })).status, 409); assert.equal((await send('unrideable/porto', { id: id('cee'), name: 'Cee', code: bike(9) })).status, 200);
  const copy = await send('unrideable/porto', { id: id('dee'), name: 'Dee', code: bike(9) }); assert.equal(copy.status, 409); assert.match(copy.error, /Cee/);
  const genes = Array.from({ length: GENES }, (_, i) => Math.cos(i * 1.7) * 1.3), zoo = creature({ ...ZOO.worm, world: 'grass', genes }), r = await send('first-steps/grass', { id: id('cee'), name: 'Cee', code: zoo }); assert.ok([409, 422].includes(r.status), 'a borrowed creature stays ours, whatever it learned');
});

test('nonsense gets nowhere', async () => {
  for (const body of ['', '{', '[]', '"hi"', { id: 'x' }, { id: id('eve') }, { id: id('eve'), code: 5 }, { id: id('eve'), code: 'b1-0-0-0-0' }, { id: id('eve'), code: 'b1-<script>' }, { id: id('eve'), code: 'f1-0-0' }, { id: id('eve'), code: 'b1-0-0-0-99-' + 'abc'.repeat(900) }, 'x'.repeat(20_000)]) { const r = await send('unrideable/stage', body); assert.ok(r.status >= 400 && r.status < 500, `${JSON.stringify(body).slice(0, 40)} got ${r.status}`); }
  for (const u of ['chess/grass', 'unrideable/everest', 'unrideable/stage/NOT-A-ROOM', 'unrideable']) assert.equal((await fetch(`${S.url}/api/arena/${u}`)).status, 404); assert.equal((await fetch(S.url + '/api/arena/unrideable/stage/live', { headers: { upgrade: 'websocket' } }).catch(() => ({ status: 400 }))).status, 400);
});

test('one monstrous bicycle can’t hold everybody up', async () => {
  let s = 7; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, monster = pack({ ...SAMPLES.proper, frame: Array.from({ length: 38 }, () => Array.from({ length: 5 }, () => ({ x: 20 + r() * 600, y: 20 + r() * 360 }))) }), t = Date.now(), [a] = await Promise.all([send('unrideable/pave', { id: id('gog'), name: 'Gog', code: monster }), fetch(url('unrideable/pave')).then(q => q.json())]); assert.equal(a.status, 422); assert.ok(Date.now() - t < 1500, `took ${Date.now() - t} ms`);
  const big = await fetch(url('unrideable/pave'), { method: 'POST', body: 'x'.repeat(3_000_000) }); assert.equal(big.status, 413);
});

test('there is one way to write a drawing, and racing somebody else’s doesn’t make it yours', async () => {
  const spelled = pack(SAMPLES.proper).replace(/^(b1-\w+-\w+-\w+)-6-/, '$1-06-'); assert.notEqual(spelled, pack(SAMPLES.proper)); assert.equal((await send('unrideable/porto', { id: id('hob'), name: 'Hob', code: spelled })).status, 409);
  const v = visitor('unrideable/scale', 'ivo', '10.2.0.1'); await v.hear('hello'); v.say({ t: 'enter', name: 'Ivo', code: bike(21), own: false }); await v.hear('race'); assert.ok(!(await (await fetch(url('unrideable/scale'))).json()).board.some(b => b.name === 'Ivo')); v.ws.close(); assert.equal((await send('unrideable/scale', { id: id('jan'), name: 'Jan', code: bike(21) })).status, 200, 'the one who drew it still can');
});

test('late entries don’t push the start back', async () => {
  const a = visitor('unrideable/porto', 'kay', '10.2.0.2'), b = visitor('unrideable/porto', 'lee', '10.2.0.3'), c = visitor('unrideable/porto', 'mia', '10.2.0.4'); await Promise.all([a, b, c].map(v => v.hear('hello'))); a.say({ t: 'enter', name: 'Kay', code: bike(22) }); const { at, now } = await a.hear('grid');
  let n = 0; const pest = setInterval(() => b.say({ t: 'enter', name: 'Lee', code: bike(30 + (n++ % 9)) }), 330); const race = await a.hear('race'); clearInterval(pest); assert.ok(race.now <= at + 1200, `${race.now - at} ms late`); assert.ok(at - now <= 3000); for (const v of [a, b, c]) v.ws.close();
});

test('looking at a made-up room leaves nothing behind, and a whole street counts as one address', async () => {
  const r = await (await fetch(url('unrideable/stage/nobodyhere'))).json(); assert.deepEqual([r.board.length, r.here, r.at], [0, 0, 0]);
  const all = await Promise.all(Array.from({ length: 24 }, (_, i) => send('unrideable/luna', { id: id('nan'), name: 'Nan', code: 'b1-0-0-0-0' }, `2001:db8:1:2::${i + 1}`))); assert.ok(all.filter(q => q.status === 429).length >= 12); assert.notEqual((await send('unrideable/luna', { id: id('nan'), name: 'Nan', code: 'b1-0-0-0-0' }, '2001:db8:1:3::1')).status, 429, 'the next street is fine');
});

test('names are short, printable and polite', () => {
  assert.equal(tidyName('  Zoë   de la Cruz-Ortega the Third '), 'Zoë de la Cruz-O'); assert.equal(tidyName('<img src=x>'), 'img srcx'); assert.equal(tidyName(''), 'Somebody'); assert.equal(tidyName('\u202Eevil'), 'evil'); assert.equal(tidyName('N4Z1 97'), 'Somebody'); assert.equal(tidyName('李雷'), '李雷'); assert.equal(tidyName({}), 'object Object'); assert.equal(tidyName(null), 'Somebody'); assert.equal(tidyName('Scunthorpe'), 'Scunthorpe'); for (const n of ['Ignazio', 'Nazim', 'प्रिया', 'தமிழ்', 'Spicer']) assert.equal(tidyName(n), n); assert.ok(tidyName('Z' + '\u0321\u0322\u031b\u0349'.repeat(9)).length <= 4);
});

test('a flood is turned away', async () => {
  const all = await Promise.all(Array.from({ length: 16 }, () => send('unrideable/luna', { id: id('fay'), name: 'Fay', code: 'b1-0-0-0-0' }, '10.9.9.9'))); assert.ok(all.filter(r => r.status === 429).length >= 5, all.map(r => r.status).join()); assert.notEqual((await send('unrideable/luna', { id: id('gus'), name: 'Gus', code: 'b1-0-0-0-0' }, '10.9.9.8')).status, 429, 'somebody else isn’t held up');
});

test('a race: everybody hears the same field, start and result', async () => {
  const a = visitor('unrideable/muro', 'hal'), b = visitor('unrideable/muro', 'ivy', '10.1.0.2'), c = visitor('unrideable/muro', 'jon', '10.1.0.3'); await Promise.all([a, b, c].map(v => v.hear('hello')));
  a.ws.send('ping'); await wait(200); assert.ok(a.heard.includes('pong')); a.say({ t: 'enter', name: 'Hal', code: bike(2) }); let g; do g = await b.hear('grid'); while (!g.at); assert.ok(g.at - g.now > 1500 && g.at - g.now <= 3000); assert.equal(g.field[0].name, 'Hal'); b.say({ t: 'enter', name: 'Ivy', code: nudge(SAMPLES.classic, 5) }); c.say({ t: 'enter', name: 'Jon', code: 'junk' }); assert.match((await c.hear('no')).why, /anywhere/); c.say({ t: 'enter', name: 'Jon', code: pack(SAMPLES.proper) });
  const [x, y, z] = await Promise.all([a.hear('race'), b.hear('race'), c.hear('race')]); assert.deepEqual(x.field, y.field); assert.deepEqual(x.field, z.field); assert.equal(x.at, y.at); assert.ok(x.at > x.now);
  assert.deepEqual(x.field.filter(f => f.live).map(f => f.name).sort(), ['Hal', 'Ivy', 'Jon']); const s = f => (f.won ? 1e5 - f.time : f.metres); assert.ok(x.field.every((f, i, l) => !i || s(l[i - 1]) >= s(f)), 'best first'); for (const f of x.field) { const r = simulate(unpack(f.code), 'muro').result; assert.equal(Math.floor(r.metres * 100) / 100, f.metres); } for (const v of [a, b, c]) v.ws.close();
});

test('alone, you get company from the leaderboard, and it says so', async () => {
  for (const [n, k] of [['kim', 11], ['lou', 13], ['max', 15]]) await send('unrideable/stage', { id: id(n), name: n, code: bike(k) }); const v = visitor('unrideable/stage', 'ned'); v.say = m => v.ws.send(JSON.stringify(m)); await v.hear('hello'); v.say({ t: 'enter', name: 'Ned', code: bike(7) }); const { field } = await v.hear('race'); assert.equal(field.filter(f => f.live).length, 1); assert.ok(field.filter(f => !f.live).length >= 2); assert.equal(new Set(field.map(f => f.code)).size, field.length); v.ws.close();
});

test('leaving calls the race off, and a private room is its own place', async () => {
  const a = visitor('unrideable/luna', 'oda'), r = visitor('unrideable/luna/abcd2345', 'pia'); await a.hear('hello'); assert.equal((await r.hear('hello')).here, 1); r.say({ t: 'enter', name: 'Pia', code: bike(4) }); const g = await r.hear('grid'); assert.equal(g.field.length, 1); assert.equal(g.at, 0, 'a private race waits for the friend'); await wait(200); assert.ok(!a.heard.some(m => m.field?.length), 'the public start line hears nothing of it');
  r.say({ t: 'leave' }); const h = await r.hear('grid'); assert.equal(h.at, 0); assert.equal(h.field.length, 0); r.say({ t: 'enter', name: 'Pia', code: bike(4) }); await r.hear('grid'); r.ws.close(); const again = visitor('unrideable/luna/abcd2345', 'quy'); await wait(400); assert.equal((await again.hear('hello')).field.length <= 1, true); let left = 1; for (let i = 0; left && i < 60; i++) { await wait(100); left = (await (await fetch(url('unrideable/luna/abcd2345'))).json()).field.length; } assert.equal(left, 0, 'closing the page leaves the race'); a.ws.close();
  again.say({ t: 'enter', name: 'Quy', code: bike(12) }); await again.hear('grid'); const friend = visitor('unrideable/luna/abcd2345', 'ray', '10.1.0.7'); await friend.hear('hello'); friend.say({ t: 'enter', name: 'Ray', code: bike(14) }); let s; do s = await friend.hear('grid'); while (s.field.length < 2); assert.ok(s.at > s.now, 'two are enough'); assert.deepEqual((await friend.hear('race')).field.filter(f => f.live).map(f => f.name).sort(), ['Quy', 'Ray']); again.ws.close(); friend.ws.close();
});

test('on the first day, ours come along, and don’t pretend to be anybody', async () => {
  for (const at of ['unrideable/luna', 'first-steps/moon']) { const v = visitor(at, 'uma' + at.length, '10.1.0.8'); await v.hear('hello'); v.say({ t: 'enter', name: 'Uma', code: at.startsWith('u') ? bike(17) : CREATURES.hills[0][1] }); const { field } = await v.hear('race'); assert.ok(field.filter(f => f.ours).length >= 2, at); assert.ok(field.every(f => f.live !== !!f.ours || !f.live)); v.ws.close(); }
});

test('erasing takes the key, and results survive a restart', async () => {
  const at = 'unrideable/scale', { board, total: had } = await (await fetch(url(at))).json(), who = board[0].who; assert.equal((await send(at, { do: 'erase', who, key: 'guess' })).status, 403); assert.equal((await send(at, { do: 'erase', who })).status, 403); assert.equal((await (await fetch(url(at))).json()).total, had);
  const before = await (await fetch(url('unrideable/pave'))).json(); await S.stop(); S = await serve(PORT, VARS, S.keep); assert.deepEqual((await (await fetch(url('unrideable/pave'))).json()).board, before.board); assert.equal((await send(at, { do: 'erase', who, key: 'sesame' })).ok, true); assert.equal((await (await fetch(url(at))).json()).total, had - 1);
});
