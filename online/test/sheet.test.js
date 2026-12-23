// The sheet of The Long Line, tested from the outside: a real Worker, real connections, real cheating.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { INK, LEAST, NEAR, Out, SAY, lengthOf, nearest, opening } from '../../long-line/web/rules.js';
import { Person, serve, wait } from './crowd-sheet.mjs';

const seed = opening(JSON.parse(readFileSync(new URL('../../long-line/web/doodles.json', import.meta.url)))), keep = mkdtempSync(path.join(tmpdir(), 'sheet-state-'));
const vars = { ADMIN_KEY: 'open sesame', SHEET_WINDOWS: 200, SHEET_TANKS: 200 }; let server, people = [];
const start = async more => { server = await serve({ port: 8792, keep, vars: { ...vars, ...more } }); };
const join = async (box, level) => { const p = new Person(server.url); people.push(p); await p.open; if (box !== null) await p.look(box, level); return p; };
const line = (n, a = 0, step = 40) => Array.from({ length: n }, (_, i) => [Math.round(Math.cos(a + i * 0.05) * step), Math.round(Math.sin(a + i * 0.05) * step)]).flat();
const tip = l => { let { x, y } = l; for (let i = 0; i < l.p.length; i += 2) { x += l.p[i]; y += l.p[i + 1]; } return [x, y]; };
const leaf = seed.find(l => l.seq > 60 && l.deep > 2 && tip(l).every(v => Math.abs(v) < 3000));
before(() => start()); after(async () => { for (const p of people) try { p.ws.close(); } catch {} await server.stop(); rmSync(keep, { recursive: true, force: true }); });

test('a new sheet opens with the drawing everybody knows', async () => {
  const p = await join([-20000, -20000, 20000, 20000]); assert.equal(p.sums.lines, seed.length); assert.equal(p.lines.size, seed.length);
  for (const l of seed) { const got = p.lines.get(l.id); assert.deepEqual([got.x, got.y, got.from, got.deep, got.p], [l.x, l.y, l.from, l.deep, l.p]); }
});

test('many people draw at the same time, and everybody ends up with the same sheet', async () => {
  const crowd = await Promise.all(Array.from({ length: 24 }, () => join())), watcher = await join();
  const done = await Promise.all(crowd.map(async (p, i) => { const l = seed[i * 3], ref = p.start(l.id, l.x, l.y), h = p.hear(m => m.t === 'done' && m.ref === ref, 9000); for (let k = 0; k < 8; k++) { p.steps(line(4, i + k * 0.2)); await wait(85); } p.steps([]); p.end(); return h; }));
  assert.equal(new Set(done.map(d => d.line.id)).size, 24); assert.equal(new Set(done.map(d => d.line.seq)).size, 24); await wait(300);
  for (const { line: l } of done) for (const p of [...crowd, watcher]) assert.deepEqual(p.lines.get(l.id)?.p, l.p, 'everybody has every line');
  assert.ok(watcher.got.messages < 24 * 9, `steps are bundled: ${watcher.got.messages} messages instead of ${24 * 9}`); assert.ok([...crowd, watcher].every(p => !p.torn), 'nobody missed a step'); assert.equal(watcher.lives.size, 0);
});

test('you can start on a line that is still being drawn', async () => {
  const [a, b, c] = [await join(), await join(), await join()], [x, y] = tip(leaf); a.start(leaf.id, x, y); const ok = await a.hear('ok'), seen = b.hear('live'); a.steps(line(20)); await seen; a.steps([]); await wait(100);
  const v = b.lives.get(ok.id), half = tip(v); const child = await b.draw(ok.id, ...half, line(12, 1.6)); assert.equal(child.t, 'done'); assert.equal(child.line.from, ok.id); assert.equal(child.line.deep, leaf.deep + 2);
  const parent = a.hear(m => m.t === 'done' && m.ref); a.steps(line(10, 1)); a.end(); const p = (await parent).line; assert.equal(p.id, ok.id); await wait(100); assert.deepEqual(c.lines.get(ok.id).p, p.p); assert.ok(nearest(p, ...half).d <= 4);
  const [way] = [c.hear('home'), c.say({ t: 'home', id: child.line.id })], home = await way; assert.deepEqual(home.lines.slice(0, 3).map(l => l.id), [child.line.id, ok.id, leaf.id]); assert.equal(home.lines.at(-1).from, 0); assert.equal(home.lines.length, child.line.deep);
});

test('lines have to start on a line', async () => {
  const p = await join(), l = seed[10];
  for (const [from, x, y] of [[l.id, l.x + 3000, l.y - 3000], [0, 500, 0], [l.id + 9999, l.x, l.y], [123456789, 0, 0], [l.id, l.x, l.y + NEAR + 30000]]) assert.equal((await p.draw(from, x, y, line(10))).why, 'off');
  assert.equal((await p.draw(0, 0, 0, line(10, 4))).t, 'done');
});

test('ink runs out, whatever the browser says', async () => {
  const p = await join(), w = await join(), l = seed[20], ref = p.start(l.id, l.x, l.y), end = p.hear(m => m.t === 'done' && m.ref === ref); p.steps(line(40, 0, 60)); await wait(150); p.steps(line(80, 2, 60));
  const d = await end; assert.ok(lengthOf(d.line.p) <= INK + 300 && lengthOf(d.line.p) > INK * 0.9, `${Math.round(lengthOf(d.line.p))} units came out`); assert.ok(d.ink < 300);
  assert.equal((await p.draw(l.id, l.x, l.y, line(10))).why, 'wait'); await wait(LEAST / 500 * 1000 + 100); assert.equal((await p.draw(l.id, l.x, l.y, line(10))).t, 'done'); await wait(50); assert.ok(w.lines.has(d.line.id));
  // a drawing that takes no time at all was not drawn by a hand
  const q = await join(); const r = q.start(l.id, l.x, l.y), cut = q.hear(m => m.t === 'done' && m.ref === r); for (let i = 0; i < 5; i++) q.steps(line(100, i, 3)); assert.ok((await cut).line.p.length / 2 < 120);
});

test('nonsense is shown the door, and hurts nobody', async () => {
  const code = async (what, first) => { const p = await join(null); if (first) { p.start(0, 0, 0); await p.hear('ok'); } for (const m of [].concat(what)) p.say(m); return (await p.closed).code; }, big = n => new Uint8Array(n).fill(2);
  assert.equal(await code('not json'), 1007); assert.equal(await code('{"t":"constructor"}'), 1007); assert.equal(await code('null'), 1007); assert.equal(await code('{"t":"start","r":1,"f":0,"x":1e999,"y":0}'), 1007); assert.equal(await code('{"t":"start","r":1,"f":0,"x":0.5,"y":0}'), 1007);
  assert.equal(await code('{"t":"start","r":1,"f":0,"x":null,"y":0}'), 1007); assert.equal(await code('{"t":"look","v":[0,0,9e9,9e9],"l":0,"s":[]}'), 1007); assert.equal(await code('{"t":"look","v":[0,0,2000000,2000000],"l":0,"s":[]}'), 1007); assert.equal(await code('x'.repeat(9000)), 1009);
  assert.equal(await code(big(3000), true), 1009); assert.equal(await code(Uint8Array.of(9, 9, 9), true), 1007); assert.equal(await code(Uint8Array.of(SAY.STEPS, 1, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255), true), 1007); assert.equal(await code(new Out().u(SAY.STEPS).u(1).u(2 ** 52).done(), true), 1007); assert.equal(await code(Array(200).fill('{"t":"reports"}')), 1008);
  const p = await join(); p.steps(line(5), 99); p.end(99); p.say({ t: 'undo', id: seed[0].id }); p.say({ t: 'erase', id: seed[0].id }); p.say({ t: 'person', id: seed[0].id }); await wait(200); await p.look(); assert.ok(p.lines.has(seed[0].id)); assert.equal((await p.draw(0, 0, 0, line(9, 2))).t, 'done');
});

test('you only hear about what you can see, but you know where to look', async () => {
  const near = await join(), away = await join([900000, 900000, 912000, 908000]), above = await join([-300000, -200000, 300000, 200000], 2), p = await join(), before = away.lines.size; assert.equal(before, 0); assert.ok(above.lines.size > 80 && above.lines.size < seed.length + 60);
  assert.ok([...above.lines.values()].reduce((a, l) => a + l.p.length, 0) < [...p.lines.values()].reduce((a, l) => a + l.p.length, 0) / 3, 'from far away the lines are simpler'); const l = seed[30], pens = away.hear('pens'); p.start(l.id, l.x, l.y); for (let i = 0; i < 14; i++) { p.steps(line(3, i * 0.3)); await wait(90); }
  await pens; assert.ok(Math.hypot(away.pens[0].x - l.x, away.pens[0].y - l.y) < 4000); assert.equal(away.lives.size, 0); assert.equal(near.lives.size, 1); assert.ok([...near.lives.values()][0].p.length > 60); const h = near.hear('done'); p.end(); await h; await wait(100); assert.equal(away.lines.size, 0);
  const n = near.lines.size; await near.look([-6000, -4000, 6000, 4000], 0, near.sums.lines + 1000); assert.equal(near.lines.size, n, 'what you have is not sent again');
});

test('a line whose drawer vanishes is finished with what arrived', async () => {
  const p = await join(), w = await join(), l = seed[40]; p.start(l.id, l.x, l.y); const { id } = await p.hear('ok'); p.steps(line(15)); await wait(120); const h = w.hear(m => m.t === 'done' && m.line.id === id); p.ws.close(); assert.ok(lengthOf((await h).line.p) > 500);
  const q = await join(); q.start(l.id, l.x, l.y); const ok = await q.hear('ok'); q.steps(line(9)); await wait(100); q.steps([]); await wait(50); const gone = w.hear(m => m.t === 'gone' && m.ids.includes(ok.id)); q.say({ t: 'drop', r: q.ref }); await gone; assert.ok(!w.lives.has(ok.id));
});

test('the last line can be taken back, until somebody builds on it', async () => {
  const p = await join(), w = await join(), l = seed[50], a = (await p.draw(l.id, l.x, l.y, line(12, 3))).line, gone = w.hear('gone'); p.say({ t: 'undo', id: a.id }); assert.deepEqual((await gone).ids, [a.id]);
  const b = (await p.draw(l.id, l.x, l.y, line(12, 3))).line, built = p.hear('built'); assert.equal((await w.draw(b.id, ...tip(b), line(12, 5))).t, 'done'); assert.equal((await built).id, b.id); p.say({ t: 'undo', id: b.id }); await wait(200); const q = await join(); assert.ok(q.lines.has(b.id)); assert.ok(!q.lines.has(a.id));
});

test('rude things can be reported and erased, and what grew on them stays', async () => {
  const rude = await join(), nice = await join(), owner = await join(), stranger = await join(), l = seed[60], bad = (await rude.draw(l.id, l.x, l.y, line(20, 2))).line, good = (await nice.draw(bad.id, ...tip(bad), line(12, 1))).line;
  stranger.say({ t: 'key', k: 'please' }); assert.equal((await stranger.hear('owner')).ok, false); stranger.say({ t: 'erase', id: bad.id }); owner.say({ t: 'key', k: 'open sesame' }); assert.equal((await owner.hear('owner')).ok, true);
  const list = owner.hear('reports'); nice.say({ t: 'report', id: bad.id }); const [r] = (await list).list; assert.equal(r.id, bad.id); assert.deepEqual([r.x, r.y, r.n], [bad.x, bad.y, 1]);
  const gone = nice.hear('gone'); owner.say({ t: 'erase', id: bad.id }); assert.deepEqual((await gone).ids, [bad.id]); const q = await join(); assert.ok(!q.lines.has(bad.id) && q.lines.has(good.id)); q.say({ t: 'home', id: good.id }); const way = (await q.hear('home')).lines; assert.ok(way[1].gone && !way[1].p.length); assert.equal(way[2].id, l.id); assert.equal((await q.draw(bad.id, bad.x, bad.y, line(9))).why, 'off');
  assert.equal((await fetch(server.url + '/api/sheet/export')).status, 401); const all = await (await fetch(server.url + '/api/sheet/export', { headers: { authorization: 'Bearer open sesame' } })).json(); assert.ok(all.lines.length > seed.length); assert.ok(!JSON.stringify(all).includes('127.0.0.1'));
});

test('it sleeps while a pen is held still, and wakes up knowing everything', async () => {
  const p = await join(), w = await join(), l = seed[70]; p.start(l.id, l.x, l.y); const { id } = await p.hear('ok'); p.steps(line(15)); p.steps([]); await wait(14000);
  const live = w.hear('live'); p.steps(line(15, 1)); p.steps([]); await live; const h = w.hear('done'); p.end(); const d = await h; assert.equal(d.line.id, id); assert.ok(lengthOf(d.line.p) > 1100); assert.ok(!w.torn);
});

test('a crash loses nothing that was finished, and no parent of it', async () => {
  const a = await join(), b = await join(), l = seed[80]; a.start(l.id, l.x, l.y); const { id } = await a.hear('ok'); a.steps(line(25)); a.steps([]); await wait(150); const child = (await b.draw(id, ...tip({ ...l, p: line(25) }), line(20, 2))).line, n = b.sums.lines; await wait(300);
  await server.stop('SIGKILL'); await start(); const q = await join(); assert.ok(q.lines.has(child.id)); assert.deepEqual(q.lines.get(child.id), child); assert.ok(q.lines.has(id), 'the unfinished parent was kept'); assert.ok(q.sums.lines >= n); assert.equal((await q.draw(child.id, ...tip(child), line(12))).t, 'done');
});

test('one address can only do so much, and everything from one person can go at once', async () => {
  await server.stop(); await start({ SHEET_WINDOWS: 4, SHEET_TANKS: 2 }); const four = []; for (let i = 0; i < 4; i++) four.push(await join()); await assert.rejects(join()); await four[3].close(); await wait(100); const p = await join(), l = seed[90];
  const long = async (q, i) => { const ref = q.start(l.id, l.x, l.y), h = q.hear(m => (m.t === 'done' && m.ref === ref) || m.t === 'no', 9000); for (let k = 0; k < 5; k++) { q.steps(line(28, i + k, 48)); await wait(100); } q.end(); return h; }, all = await Promise.all([...four.slice(0, 3), p].map(long)), ink = all.reduce((a, d) => a + (d.line ? lengthOf(d.line.p) : 0), 0);
  assert.ok(ink < 3 * INK, `four windows together drew ${Math.round(ink)} units, not ${4 * INK}`);
  const mine = all.find(d => d.line).line, before = p.sums.lines; p.say({ t: 'key', k: 'open sesame' }); await p.hear('owner'); const said = p.hear('said', 9000); p.say({ t: 'person', id: mine.id }); assert.match((await said).text, /Erased \d+ lines/); await wait(100); assert.ok(p.sums.lines < before - 30); assert.ok(p.sums.lines >= seed.length); assert.match((await four[0].draw(l.id, l.x, l.y, line(10))).why, /tomorrow/);
});
