import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  In, INK, LEAST, LEVELS, LIMIT, NEAR, Out, POINTS, Pen, REFILL, SHORTEST, boxOf, cornerOf, filled, fromAfar, idOf, keyOf, keyOfId, lengthOf,
  levelFor, nearest, opening, pack, placeOf, simplify, square, tidy, touches, unpack,
} from '../web/rules.js';
import { flat } from '../web/curve.js';
import { Store, spot } from '../web/store.js';
import { COLOURS, colourOf } from '../web/paper.js';

const doodles = JSON.parse(readFileSync(new URL('../web/doodles.json', import.meta.url))), seed = opening(doodles);
let s = 5; const rnd = (n = 1) => ((s = (s * 48271) % 2147483647) / 2147483647) * n, int = (a, b) => Math.round(a + rnd(b - a));
const wiggle = (n = 60) => { const p = []; let a = rnd(7); for (let i = 0; i < n; i++) { a += rnd(0.8) - 0.4; p.push((int(-3, 3) + Math.cos(a) * 26) | 0, (int(-3, 3) + Math.sin(a) * 26) | 0); } return p; };

test('the opening drawing obeys its own rule and hangs together', () => {
  assert.ok(seed.length >= 150 && seed.length <= 250, `${seed.length} lines`); const byId = new Map(seed.map(l => [l.id, l])); assert.equal(byId.size, seed.length);
  for (const l of seed) {
    assert.ok(l.p.length && l.p.length <= POINTS * 2 && l.p.every(Number.isInteger)); const long = lengthOf(l.p); assert.ok(long >= SHORTEST && long <= INK, `line ${l.seq} uses ${Math.round(long)}`);
    const from = l.from ? byId.get(l.from) : { x: 0, y: 0, p: [], seq: 0, deep: 0 }; assert.ok(from && from.seq < l.seq, 'parents come first'); assert.ok(nearest(from, l.x, l.y).d <= NEAR, `line ${l.seq} starts on a line`); assert.equal(l.deep, from.deep + 1);
    let steps = 0; for (let q = l; q; q = byId.get(q.from)) assert.ok(steps++ < seed.length); assert.equal(steps, l.deep, 'and leads back to the first dot');
  }
});

test('it grows in every direction, with plenty to see at home', () => {
  const b = seed.map(boxOf).reduce((a, c) => [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[2]), Math.max(a[3], c[3])]); for (const v of b) assert.ok(Math.abs(v) > 5000);
  const pictures = seed.filter(l => l.name); assert.ok(new Set(pictures.map(l => l.name)).size > 60); assert.ok(pictures.filter(l => touches(boxOf(l), [-5200, -2900, 5200, 2900])).length > 25);
});

test('a pen only draws what its ink allows', () => {
  const pen = new Pen(0, 0, 1000); assert.ok(pen.step(600, 0)); assert.ok(pen.step(0, 600)); assert.deepEqual([pen.x, pen.y], [600, 400]); assert.ok(pen.dry); assert.equal(pen.step(5, 5), false);
  const odd = new Pen(0, 0, INK); for (const [x, y] of [[NaN, 1], [1, Infinity], [0.5, 0], ['4', 4], [undefined, 1], [0, 0]]) assert.equal(odd.step(x, y), false); assert.deepEqual(odd.p, []); assert.equal(odd.ink, INK);
  const edge = new Pen(LIMIT - 5, 0, INK); assert.equal(edge.step(10, 0), false); assert.ok(edge.step(5, 0));
  for (let round = 0; round < 200; round++) { const p = new Pen(int(-9e6, 9e6), 3, rnd(INK)), had = p.ink; for (let i = 0; i < 900; i++) p.step(int(-60, 60), int(-60, 60)); assert.ok(lengthOf(p.p) <= had + 1e-6 && p.p.length <= POINTS * 2); }
  assert.equal(filled(0, 1000, 3000), REFILL * 2); assert.equal(filled(100, 0, 1e9), INK); assert.equal(filled(300, 5000, 1000), 300); assert.ok(LEAST > SHORTEST);
});

test('snapping finds the closest spot, on the curve you see', () => {
  const l = { x: 100, y: 100, p: [400, 0, 0, 400] }; let n = nearest(l, 300, 160); assert.deepEqual([n.x, n.y, Math.round(n.d)], [300, 100, 60]); n = nearest(l, 900, 900); assert.deepEqual([n.x, n.y], [500, 500]); n = nearest(l, -50, 100); assert.deepEqual([n.x, n.y, n.d], [100, 100, 150]);
  for (const line of seed) { const c = flat(line); for (let i = 0; i < c.X.length; i += 5) assert.ok(nearest(line, Math.round(c.X[i]), Math.round(c.Y[i])).d < NEAR - 8, 'what the page offers, the server accepts'); }
  const store = new Store(); for (const line of seed) store.add({ ...line }); for (let i = 0; i < 60; i++) { const line = seed[int(0, seed.length - 1)], c = flat(line), k = int(0, c.X.length - 1), hit = store.nearest(c.X[k] + 9, c.Y[k] - 9, 60); assert.ok(hit && hit.d <= 13); assert.ok(spot(hit.line, hit.x, hit.y).d < 1e-6); }
});

test('lines come out of their packing the way they went in', () => {
  for (let i = 0; i < 300; i++) { const x = int(-LIMIT, LIMIT), y = int(-LIMIT, LIMIT), l = { id: idOf(keyOf(square(x), square(y)), int(1, 9000)), seq: int(1, 1e6), at: int(0, 3e8), from: i % 7 ? idOf(keyOf(square(x), square(y)) + int(-1, 1), int(1, 9000)) : 0, deep: int(1, 4000), x, y, p: wiggle(int(1, 90)) }; if (l.from === l.id) continue; l.x |= 0; l.y |= 0; if (i % 9 === 0) l.gone = true; assert.deepEqual(unpack(new In(pack(l).done())), l); }
  for (const n of [0, 1, 127, 128, 16383, 2 ** 31, 2 ** 44, Number.MAX_SAFE_INTEGER]) assert.equal(new In(new Out().u(n).done()).u(), n); for (const n of [0, -1, 63, -64, 64, -(2 ** 40)]) assert.equal(new In(new Out().s(n).done()).s(), n);
  const bytes = pack(seed[20]).done(); for (let i = 0; i < bytes.length; i++) assert.throws(() => unpack(new In(bytes.subarray(0, i))), RangeError); assert.throws(() => new In(new Uint8Array(12).fill(255)).u(), RangeError); assert.throws(() => new In(Uint8Array.of(1, 2)).steps(9e9), RangeError);
  const size = seed.reduce((a, l) => a + pack(l).done().length, 0) / seed.length; assert.ok(size < 190, `${Math.round(size)} bytes for a line`);
});

test('numbers of lines say where they are', () => { for (let i = 0; i < 500; i++) { const tx = int(-2040, 2040), ty = int(-2040, 2040), n = int(1, 1e6), id = idOf(keyOf(tx, ty), n); assert.ok(Number.isSafeInteger(id)); assert.deepEqual(cornerOf(keyOfId(id)), [tx, ty]); assert.equal(placeOf(id), n); } });

test('simpler lines stay where they were', () => {
  for (let i = 0; i < 120; i++) { const p = wiggle(80), l = { x: 0, y: 0, p }; for (const tol of [2, 16, 64]) { const q = simplify(p, tol), m = { x: 0, y: 0, p: q }; let x = 0, y = 0; assert.ok(q.length <= p.length); for (let k = 0; k < p.length; k += 2) { x += p[k]; y += p[k + 1]; assert.ok(nearest(m, x, y).d <= tol + 1e-6); } const end = a => a.reduce((s, v, k) => { s[k % 2] += v; return s; }, [0, 0]); assert.deepEqual(end(q), end(l.p)); } }
  const straight = simplify(Array(50).fill([10, 10]).flat(), 2); assert.deepEqual(straight, [500, 500]); assert.ok(tidy(wiggle(200)).length < 400);
  assert.equal(fromAfar({ x: 0, y: 0, p: [50, 0] }, 2), null); assert.equal(fromAfar(seed[0], 0), seed[0]); assert.ok(fromAfar(seed[0], 2).p.length < seed[0].p.length / 3); assert.deepEqual([levelFor(1), levelFor(0.04), levelFor(0.02), levelFor(0.001)], [0, 0, 1, 2]);
});

test('the paper is the same for everybody, and black shows on all of it', () => {
  const light = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, ink = light('#15131f'), used = new Set();
  for (let i = -40; i < 40; i++) for (let j = -40; j < 40; j++) used.add(colourOf(i, j)); assert.equal(used.size, 8); assert.equal(colourOf(0, 0), '#ffc933'); for (const [a, b] of [[1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]]) assert.notEqual(colourOf(a, b), colourOf(0, 0), 'home stands out');
  for (const c of COLOURS) assert.ok((light(c) + 0.05) / (ink + 0.05) > 7, c); assert.equal(LEVELS.length, 3);
});

test('a store hands out what is in view, from whatever detail it has', () => {
  const store = new Store(), box = [-3000, -3000, 3000, 3000]; for (const l of seed) { const f = fromAfar(l, 1); if (f) store.add({ ...f }, 1); } const rough = store.near(box, 0); assert.ok(rough.length > 30 && rough.every(l => l.level === 1)); assert.ok(!store.complete(box, 0));
  for (const l of seed) store.add({ ...l }, 0); for (const [i, j] of store.squares(box, 0)) store.saw(0, i, j, 9); const fine = store.near(box, 0); assert.ok(fine.every(l => l.level === 0)); assert.ok(fine.length >= rough.length); const id = fine[3].id; store.remove(id); assert.ok(!store.near(box, 0).some(l => l.id === id)); assert.equal(store.get(id), undefined);
});
