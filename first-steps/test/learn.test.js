import test from 'node:test';
import assert from 'node:assert/strict';
import { Learner, eigen } from '../js/learn.js';
import { buildBody } from '../js/body.js';
import { attempt, GENES } from '../js/world.js';
import { ZOO } from '../js/zoo.js';

test('eigenvectors really are', () => {
  let s = 4; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, n = 12, A = Array.from({ length: n }, () => Array.from({ length: n }, r)), M = A.map((_, i) => A.map((_, j) => A.reduce((q, row) => q + row[i] * row[j], 0))), { values, vectors } = eigen(M);
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { const mv = M[i].reduce((q, m, j) => q + m * vectors[j][k], 0); assert.ok(Math.abs(mv - values[k] * vectors[i][k]) < 1e-6); }
});

test('it climbs a long thin ridge, which needs genes that change together', () => {
  // the Rosenbrock function: easy to get near, hard to finish
  const f = x => { let s = 0; for (let i = 0; i + 1 < x.length; i++) s += 100 * (x[i + 1] - x[i] ** 2) ** 2 + (1 - x[i]) ** 2; return -s; }, l = new Learner(8, { seed: 2 });
  for (let g = 0; g < 700 && !(l.best?.score > -1e-6); g++) { const t = l.ask(); l.tell(t, t.map(f)); }
  assert.ok(l.best.score > -1e-6, `got to ${l.best.score} in ${l.gen}`);
});

for (const id of ['dog', 'worm', 'blob']) test(`a ${id} learns to walk`, () => {
  const b = buildBody(ZOO[id].strokes), l = new Learner(GENES, { pop: 14, seed: 6 }); let first = 0;
  for (let g = 0; g < 26; g++) { const t = l.ask(), r = t.map(x => attempt(b, x, 'grass').score); if (!g) first = r.reduce((a, c) => a + c) / r.length; l.tell(t, r); }
  assert.ok(l.best.score > 4 && l.best.score > first * 3, `started at ${first.toFixed(1)}, best ${l.best.score.toFixed(1)}`);
});
