import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBody, scan, SHEET } from '../js/body.js';
import { sine, Creature, WORLDS, GENES, HZ, attempt } from '../js/world.js';
import { pack, unpack, tidy, thin } from '../js/share.js';
import { ZOO } from '../js/zoo.js';

const random = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

test('an outline is filled in, an open curve is not', () => {
  const closed = scan([{ c: 0, w: 20, p: [100, 100, 300, 100, 300, 250, 100, 250, 100, 100] }]), open = scan([{ c: 0, w: 20, p: [100, 100, 300, 100, 300, 250, 100, 250] }]);
  assert.ok(closed.area > 200 * 150); assert.ok(open.area < closed.area * 0.7);
});

test('any scribble becomes one connected body of a sensible size', () => {
  const r = random(5); let made = 0;
  for (let i = 0; i < 150; i++) {
    const strokes = Array.from({ length: 1 + Math.floor(r() * 6) }, () => ({ c: 1, w: 26, p: Array.from({ length: 2 * (2 + Math.floor(r() * 6)) }, (_, k) => 20 + r() * ((k % 2 ? SHEET.h : SHEET.w) - 40)) }));
    const b = buildBody(strokes); if (!b) continue; made++;
    assert.ok(b.cells.length >= 3 && b.cells.length <= 130, `${b.cells.length} cells`);
    const seen = new Set([0]), todo = [0]; while (todo.length) { const c = b.cells[todo.pop()]; b.cells.forEach((q, k) => { if (!seen.has(k) && Math.abs(q.gx - c.gx) + Math.abs(q.gy - c.gy) === 1) { seen.add(k); todo.push(k); } }); }
    assert.equal(seen.size, b.cells.length, 'in one piece');
  }
  assert.ok(made > 140);
});

test('a dot is too small to live', () => assert.equal(buildBody([{ c: 0, w: 10, p: [50, 50, 52, 50] }]), null));

test('our own sine is close to the real one', () => { for (let x = -40; x < 40; x += 0.037) assert.ok(Math.abs(sine(x) - Math.sin(x)) < 0.012, `${x}: ${sine(x)} vs ${Math.sin(x)}`); });

test('physics stays calm, whatever the genes say', () => {
  const r = random(9);
  for (const world of Object.keys(WORLDS)) for (const z of Object.values(ZOO)) {
    const c = new Creature(buildBody(z.strokes), Array.from({ length: GENES }, () => (r() - 0.5) * 9), world);
    for (let i = 0; i < HZ * 4; i++) c.step();
    for (let i = 0; i < c.n; i++) { assert.ok(Number.isFinite(c.x[i] + c.y[i])); assert.ok(c.y[i] > c.world.ground(c.x[i]) - 3 && c.y[i] < 900, `${world}: a foot at ${c.y[i].toFixed(0)}`); }
    let worst = 0; for (let i = 0; i < c.sa.length; i++) worst = Math.max(worst, Math.hypot(c.x[c.sa[i]] - c.x[c.sb[i]], c.y[c.sa[i]] - c.y[c.sb[i]]) / c.size); assert.ok(worst < 4, `${world}: stretched ${worst.toFixed(1)} times`);
  }
});

test('a creature with no ideas stays where it is', () => { const { far } = attempt(buildBody(ZOO.dog.strokes), new Array(GENES).fill(0), 'grass'); assert.ok(Math.abs(far) < 0.3, `drifted ${far}`); });

test('a link brings back exactly the same creature and the same walk', () => {
  const r = random(3);
  for (const z of Object.values(ZOO)) {
    const genes = tidy(Array.from({ length: GENES }, () => (r() - 0.5) * 4)), a = unpack(pack({ ...z, world: 'hills', genes })), code = pack(a), b = unpack(code);
    assert.match(code, /^[A-Za-z0-9-]+$/); assert.ok(code.length < 900, `${code.length} characters`); assert.deepEqual(a, b); assert.equal(a.world, 'hills'); a.genes.forEach((g, i) => assert.ok(Math.abs(g - genes[i]) < 1e-9));
    assert.equal(attempt(buildBody(a.strokes), a.genes, 'hills').far, attempt(buildBody(b.strokes), b.genes, 'hills').far);
  }
});

test('nonsense links are ignored', () => { for (const s of ['', '#', 'f1', 'f1-9-0', 'f1-0-99', 'f1-0-0-zz', 'f1-0-0-0d!!!', 'f1-0-0-0d000000-g-12', '#hello', 'f1-0-1-']) { const u = unpack(s); assert.ok(u === null || Array.isArray(u.strokes), s); } });
test('thinning keeps the ends', () => { const p = Array.from({ length: 100 }, (_, i) => (i % 2 ? 50 : i * 3)), t = thin(p); assert.equal(t.length, 4); });
