import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, buildFrame, simplify, chainEngages } from '../js/build.js';
import { simulate } from '../js/physics.js';
import { SAMPLES } from '../js/samples.js';
import { FINISH_M, HAIRPIN_M, groundY } from '../js/stage.js';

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
  assert.ok(Math.abs(r.metres - HAIRPIN_M) < 5);
});

test('no chain means coasting, then stopping', () => {
  const r = simulate(proper({ chain: [] })).result;
  assert.equal(r.cause, 'stopped');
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

test('the ground is continuous', () => {
  for (let x = -800; x < FINISH_M * 80 + 1000; x += 4) assert.ok(Math.abs(groundY(x + 4) - groundY(x)) < 12);
});
