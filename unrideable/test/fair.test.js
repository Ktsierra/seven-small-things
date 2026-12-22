// Is it fair? People draw with a mouse on a bus. Proper bicycles, badly drawn, have to work.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../js/physics.js';
import { buildFrame, analyse, FRONT } from '../js/build.js';
import { SAMPLES } from '../js/samples.js';
import { pack, unpack } from '../js/share.js';

let seed = 11;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
const shake = (d, by) => {
  const p = q => q && { x: q.x + rnd() * by, y: q.y + rnd() * by };
  return { frame: d.frame.map(s => s.map(p)), chain: d.chain.map(s => s.map(p)), saddle: p(d.saddle), bars: p(d.bars), pedals: p(d.pedals) };
};

test('a proper bicycle drawn up to 12 units off still gets there', () => {
  const far = Array.from({ length: 30 }, () => simulate(unpack(pack(shake(SAMPLES.proper, 12)))).result.metres);
  const won = far.filter(m => m >= 160).length;
  assert.ok(won >= 24, `only ${won} of 30 finished: ${far.map(Math.round)}`);
  assert.ok(Math.min(...far) > 80, `one stopped after ${Math.min(...far)} m`);
});

test('pedals on the front axle never cost you the wheel', () => {
  for (let i = 0; i < 400; i++) {
    const a = analyse(shake(SAMPLES.velocipede, 9));
    if (a.direct !== 'front') continue;
    assert.ok(a.wheelsJoined, 'the front wheel came loose in the drawing');
    assert.ok(!a.frame.joints.some(j => j.kind === 'pedals'), 'two joints fighting over one axle');
  }
  const f = buildFrame({ ...SAMPLES.velocipede, pedals: { x: FRONT.x + 6, y: FRONT.y - 6 } });
  assert.ok(f.joints.some(j => j.kind === 'front') && f.edges.length);
});

test('a link rides exactly like the drawing it came from', () => {
  for (const d of [...Object.values(SAMPLES), ...Array.from({ length: 60 }, () => shake(SAMPLES.proper, 14))]) { const once = pack(d); assert.equal(pack(unpack(once)), once); }
  assert.ok(simulate(unpack(pack(SAMPLES.velocipede))).result.metres >= 160);
  const zigzag = Array.from({ length: 70 }, (_, i) => ({ x: 60 + i * 7, y: i % 2 ? 90 : 200 }));
  assert.equal(unpack(pack({ ...SAMPLES.proper, frame: [zigzag] })).frame[0].length, 70);
});
