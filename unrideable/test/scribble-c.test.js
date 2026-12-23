import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../js/physics.js';

test('physics never explodes, whatever people scribble', () => {
  let seed = 99991;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pt = () => ({ x: 60 + rnd() * 520, y: 40 + rnd() * 280 });
  for (let i = 0; i < 8; i++) {
    const d = {
      frame: Array.from({ length: 2 + Math.floor(rnd() * 7) }, () => Array.from({ length: 2 + Math.floor(rnd() * 5) }, pt)),
      chain: rnd() < 0.5 ? [] : [[pt(), pt(), pt()]],
      saddle: rnd() < 0.8 ? pt() : null, bars: rnd() < 0.8 ? pt() : null, pedals: rnd() < 0.8 ? pt() : null,
    };
    const r = simulate(d, ['stage', 'pave', 'muro', 'scale', 'porto', 'luna'][i % 6], 25);
    for (const n of r.nodes) {
      assert.ok(Number.isFinite(n.x + n.y + n.vx + n.vy), `scribble ${i} produced NaN`);
      assert.ok(Math.hypot(n.vx, n.vy) < 6000, `scribble ${i} exploded: ${Math.hypot(n.vx, n.vy).toFixed(0)}`);
    }
  }
});
