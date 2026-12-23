import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, buildFrame, simplify, chainEngages } from '../js/build.js';
import { simulate } from '../js/physics.js';
import { SAMPLES } from '../js/samples.js';
import { COURSES } from '../js/stage.js';
import { sine, cosine, angle, hyp } from '../js/exact.js';
import { pack, unpack } from '../js/share.js';
import { createHash } from 'node:crypto';

const copy = o => structuredClone(o);
const proper = change => Object.assign(copy(SAMPLES.proper), change);
const wobble = (pts, a) => pts.flatMap((p, i) => {
  if (!i) return [p];
  const q = pts[i - 1], n = 12, out = [];
  for (let k = 1; k <= n; k++) out.push({ x: q.x + ((p.x - q.x) * k) / n + Math.sin(k * 2.3) * a, y: q.y + ((p.y - q.y) * k) / n + Math.cos(k * 1.7) * a });
  return out;
});

test('simplify keeps corners and drops jitter', () => {
  const s = simplify([{ x: 0, y: 0 }, { x: 50, y: 1 }, { x: 100, y: 0 }, { x: 100, y: 80 }], 5);
  assert.equal(s.length, 3);
});

test('tubes that touch are welded into one frame', () => {
  const a = analyse(SAMPLES.proper);
  assert.ok(a.wheelsJoined && a.saddle && a.bars && a.pedals);
  assert.equal(a.drive, 'rear');
  assert.ok(a.steer.ok);
});

test('a shaky hand draws the same bicycle', () => {
  const d = proper();
  d.frame = d.frame.map(s => wobble(s, 2.5));
  const a = analyse(d);
  assert.ok(a.wheelsJoined && a.saddle && a.bars && a.pedals && a.steer.ok, JSON.stringify(a.steer));
});

test('crossing tubes share a joint', () => {
  const f = buildFrame({ frame: [[{ x: 200, y: 100 }, { x: 300, y: 200 }], [{ x: 200, y: 200 }, { x: 300, y: 100 }]], chain: [], saddle: null, bars: null, pedals: null });
  assert.equal(f.edges.length, 4);
});

test('a tube between both hubs locks the steering', () => {
  assert.equal(analyse(SAMPLES.classic).steer.why, 'welded');
  const d = proper();
  d.frame.push([{ x: 285, y: 268 }, { x: 468, y: 262 }]);
  assert.equal(analyse(d).steer.ok, false);
});

test('the chain knows what it is wrapped around', () => {
  assert.deepEqual([...chainEngages(SAMPLES.proper)].sort(), ['pedals', 'rear']);
  assert.deepEqual([...chainEngages(SAMPLES.classic)].sort(), ['front', 'pedals', 'rear']);
});

test('a real bicycle finishes the stage', () => {
  const r = simulate(SAMPLES.proper);
  assert.ok(r.result.won, `stopped at ${r.result.metres}`);
});

test('a bicycle that cannot steer never survives the hairpin', () => {
  const r = simulate(SAMPLES.classic).result;
  assert.equal(r.cause, 'cliff');
  assert.ok(Math.abs(r.metres - COURSES.stage.hairpin) < 5);
});

test('no chain means coasting, until the broom wagon comes', () => {
  const r = simulate(proper({ chain: [] })).result;
  assert.ok(['stopped', 'broom'].includes(r.cause), r.cause);
  assert.ok(r.metres > 20 && r.metres < 52, `${r.metres}`);
});

test('a frame without triangles folds', () => {
  const r = simulate(SAMPLES.noodle);
  assert.ok(r.result.metres < 60);
  assert.ok(r.bends.some(b => b.bent > 0.3));
});

test('a wheel on the front chain drops it when the bars turn', () => {
  const r = simulate(proper({ chain: [[{ x: 285, y: 268 }, { x: 468, y: 262 }]] }));
  assert.ok(r.events.some(e => e.what === 'chain-off'));
  assert.equal(r.result.won, false);
});

test('a chain around both wheels cannot take a corner', () => {
  const r = simulate(proper({ chain: [[{ x: 172, y: 262 }, { x: 285, y: 268 }, { x: 468, y: 262 }]] })).result;
  assert.equal(r.cause, 'cliff');
});

test('an empty sheet does not crash', () => {
  const r = simulate({ frame: [], chain: [], saddle: null, bars: null, pedals: null });
  assert.ok(r.over && r.result.metres < 3);
});

test('the same drawing always rides the same way', () => {
  assert.equal(simulate(SAMPLES.noodle).result.metres, simulate(SAMPLES.noodle).result.metres);
});

test('the ground is continuous, except where the harbour is', () => {
  for (const K of Object.values(COURSES)) for (let x = -800; x < K.finish * 80 + 1000; x += 4) { const m = x / 80; if (K.gaps?.some(([a, b]) => m > a - 0.2 && m < b + 0.2)) continue; assert.ok(Math.abs(K.ground(x + 4) - K.ground(x)) < 12, `${K.id} jumps at ${m} m`); }
});

test('a real bicycle can finish every course, and folding ones cannot', () => {
  for (const id of Object.keys(COURSES)) { const r = simulate(unpack(pack(SAMPLES.proper)), id).result; assert.ok(r.won, `${id}: ${r.metres} m, ${r.cause}`); assert.ok(!simulate(unpack(pack(SAMPLES.noodle)), id).result.won, `the noodle finished ${id}`); }
});

test('the courses ask different questions', () => {
  const won = (s, id) => simulate(unpack(pack(SAMPLES[s])), id).result.won;
  assert.ok(!won('classic', 'stage') && won('classic', 'scale'), 'a bicycle that can’t turn is fine where nobody has to'); assert.ok(!won('classic', 'muro'), 'and too heavy for the wall');
  assert.equal(simulate({ ...unpack(pack(SAMPLES.proper)), chain: [] }, 'muro').result.won, false);
});

test('falling short of a ferry means getting wet', () => {
  const r = simulate({ ...unpack(pack(SAMPLES.proper)), chain: [] }, 'porto').result; assert.ok(!r.won); const slow = Array.from({ length: 6 }, (_, i) => simulate(proper({ saddle: { x: 236 + i * 6, y: 110 - i * 9 }, chain: i % 2 ? [] : SAMPLES.proper.chain }), 'porto').result.cause); assert.ok([r.cause, ...slow].every(Boolean));
});

test('our own maths is close enough to the real thing', () => {
  for (let i = -500; i < 500; i++) { const x = i * 0.0731; assert.ok(Math.abs(sine(x) - Math.sin(x)) < 1e-6); assert.ok(Math.abs(cosine(x) - Math.cos(x)) < 1e-6); assert.ok(Math.abs(angle(Math.sin(x), Math.cos(x)) - Math.atan2(Math.sin(x), Math.cos(x))) < 1e-6 || Math.abs(Math.abs(x % (2 * Math.PI)) - Math.PI) < 1e-3); }
  assert.equal(hyp(3, 4), 5);
});

// Leaderboards and races lean on every computer getting the same ride. If this fingerprint changes,
// the physics changed: fine if you meant to, but every score so far was for another game.
test('every ride comes out the same to the last bit', () => {
  const h = createHash('sha256'); for (const id of Object.keys(COURSES)) for (const s of Object.values(SAMPLES)) { const r = simulate(unpack(pack(s)), id); h.update(Float64Array.from([r.time, ...r.nodes.flatMap(n => [n.x, n.y, n.vx, n.vy])])); }
  assert.equal(h.digest('hex').slice(0, 16), '9eeeeea4d76caa14');
});

test('the paper says what really went wrong', async () => {
  const { verdict } = await import('../js/verdict.js'), of = (d, id) => verdict(simulate(unpack(pack(d)), id));
  assert.match(of(proper({ pedals: null, chain: [] }), 'stage').head, /Nothing to push/); assert.match(of(proper({ chain: [] }), 'muro').head, /hill|decorative/); assert.match(of(SAMPLES.classic, 'muro').head, /wall|heavy/i);
  for (const id of Object.keys(COURSES)) { const v = of(SAMPLES.proper, id); assert.ok(v.head && v.sub && v.score === 4, `${id}: ${v.head}`); }
});
