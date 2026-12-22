// Where everything stands. Pure geometry, no rendering, so it can be tested.
import { glyph, rows as arrange, seeded } from './letters.js';

export const R = 10;             // inside radius of the glass
export const FLOOR = -4.4;       // height of the snow in the middle
export const TRACK = 8.05;       // radius of the railway
const GAP = 0.62;                // between letters, in glyph units

const SPACE = 2.4;               // between words that share a row
const step = c => (c === ' ' ? SPACE : glyph(c).width + GAP);
const rowWidth = w => [...w].reduce((s, c) => s + step(c), -GAP);
const chord = (y, z) => Math.sqrt(Math.max(0, (R - 0.7) ** 2 - y * y - z * z));

export function layout(text) {
  const rows = arrange(text);
  const rnd = seeded(rows.join(' ') || 'nobody');
  const n = rows.length;
  const letters = [], terraces = [];

  // rows step up a hillside; the last word stands in front so it reads top to bottom
  let z = n === 1 ? 0.6 : 2.2 + (n > 2 ? 1 : 0), y = FLOOR;
  const depthStep = n > 2 ? 2.5 : 3.1;
  [...rows].reverse().forEach((w, i) => {
    const wide = rowWidth(w);
    // the largest size that still fits under the glass on this terrace
    let s = n === 1 ? 1.12 : n === 2 ? 0.74 : n === 3 ? 0.52 : 0.4;
    const fits = k => { const top = y + 8 * k; return wide * k * 0.5 + 0.35 <= Math.min(chord(top - 1.6 * k, z), chord(y, z), i === 0 ? 7.05 : 7.4); };
    while (!fits(s) && s > 0.12) s *= 0.97;
    // long names make narrow plots, and narrow plots make tall houses
    let tall = Math.max(1, Math.min(1.95, (n === 1 ? 5.4 : n === 2 ? 3.8 : 2.8) / (6 * s)));
    while (tall > 1 && Math.hypot(wide * s * 0.5 + 0.2, y + 6.9 * s * tall, z) > R - 0.55) tall -= 0.03;
    const depth = 1.7 * s + 0.25;
    if (i > 0) terraces.push({ y, z, w: Math.min(wide * s + 2.6, chord(y, z) * 2 - 0.6), d: depth + 2.2 });
    let x = (-wide * s) / 2;
    for (const c of w) {
      if (c === ' ') { x += SPACE * s; continue; }
      const g = glyph(c);
      const mid = x + (g.width * s) / 2;
      letters.push({ ch: c, x: mid, y: y - 0.06, z: z - (mid * mid) / 60 + (rnd() - 0.5) * 0.25, s, tall, depth, turn: -mid * 0.018, row: i, tint: rnd(), lit: rnd() });
      x += (g.width + GAP) * s;
    }
    y += 6.4 * s * tall + 0.45; z -= depthStep;
  });

  // trees and lamps wherever there is room
  const taken = letters.map(l => ({ x: l.x, z: l.z, r: (glyph(l.ch).width * l.s) / 2 + 0.45, d: l.depth / 2 + 0.5 }));
  const free = (x, zz, r) => taken.every(t => Math.abs(t.x - x) > t.r + r || Math.abs(t.z - zz) > t.d + r);
  const hill = (x, zz) => terraces.some(t => ((x / (t.w / 2 + 0.8)) ** 2 + ((zz - t.z) / (t.d / 2 + 0.8)) ** 2) < 1);
  const trees = [];
  for (let i = 0; i < 900 && trees.length < 34; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (R - 1.7);
    const x = Math.sin(a) * r, zz = Math.cos(a) * r, d = Math.hypot(x, zz);
    let size = 0.55 + rnd() * 0.75;
    if (Math.abs(d - TRACK) < 0.75 + size * 0.35 || hill(x, zz)) continue;
    // keep the name easy to read: low trees behind it, only saplings in front
    const back = letters.length && zz < letters[0].z && Math.abs(x) < 7.2 && Math.min(...letters.map(l => 6 * l.s * l.tall)) * 0.42;
    if (back && size * 2.6 > back) size = Math.max(0.32, back / 2.6);
    const front = zz > (letters[0]?.z ?? 0) && Math.abs(x) < 6.6;
    if (front && (d < TRACK || rnd() < 0.6)) continue;
    if (!free(x, zz, 0.25 + size * 0.4) || trees.some(t => Math.hypot(t.x - x, t.z - zz) < (t.size + size) * 0.52)) continue;
    if (d > R - 2 && size > 0.9) continue;
    trees.push({ x, z: zz, size, y: FLOOR + ground(x, zz), lit: false });
  }
  const lamps = [];
  const fz = (letters.length ? Math.max(...letters.filter(l => l.row === 0).map(l => l.z + l.depth / 2)) : 0) + 1.15;
  const span = letters.length ? Math.max(1.6, Math.min(5.4, Math.max(...letters.filter(l => l.row === 0).map(l => Math.abs(l.x))) + 0.9)) : 3;
  for (const sx of [-1, 1]) lamps.push({ x: sx * span, z: Math.min(fz, 5.2), y: FLOOR });
  return { rows, letters, terraces, trees, lamps, population: letters.length, rnd };
}

// a gentle mound, level where the town stands and where the train runs
export function ground(x, z) {
  const d = Math.hypot(x, z);
  return d < 7.1 ? 0 : -0.16 * Math.min(1, (d - 7.1) / 0.6) ** 2 - Math.max(0, d - 8.6) * 0.3;
}
