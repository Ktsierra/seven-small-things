// Soft-body physics, and the thing that moves the muscles.
//
// Everything here must give exactly the same answer on every computer, because a creature
// is shared as a drawing and a list of numbers. Math.sin is allowed to differ between
// browsers, so this file brings its own.
export const HZ = 90, G = 1150, GENES = 24;
export const LIFE = 9;            // seconds in one attempt
export const METRE = 100;

const TAU = Math.PI * 2;
export function sine(x) { x /= TAU; x -= Math.floor(x); x = x * 2 - 1; const y = 4 * x * (1 - Math.abs(x)); return -(0.775 * y + 0.225 * y * Math.abs(y)); }
const squash = x => x / (1 + Math.abs(x)), sq = x => x * x;        // x ** 2 is allowed to differ between browsers, x * x is not

export const WORLDS = {
  grass: { name: 'Grass', flat: true, g: 1, grip: 0.8, ground: () => 0 },
  hills: { name: 'Hills', g: 1, grip: 0.85, ground: x => (x < 80 ? 0 : 34 * (1 - sine(1.5708 + (x - 80) / 95)) / 2 + Math.min(1, (x - 80) / 900) * 22 * (1 - sine(1.5708 + (x - 80) / 41)) / 2) },
  steps: { name: 'Steps', g: 1, grip: 0.85, ground: x => (x < 130 ? 0 : Math.floor((x - 130) / 130 + 1) * 17) },
  ice: { name: 'Ice', flat: true, g: 1, grip: 0.045, ground: () => 0 },
  moon: { name: 'Moon', g: 0.22, grip: 0.8, ground: x => (x < 80 ? 0 : 10 * (1 - sine(1.5708 + (x - 80) / 60)) / 2) },
};

/** Works out each cell's part in the dance from the genes: how much it stretches and leans, and when. */
export function wire(body, genes) {
  const { cells, nx, ny } = body, g = i => genes[i] || 0, n = cells.length;
  const amp = new Float64Array(n), phase = new Float64Array(n), lean = new Float64Array(n), when = new Float64Array(n);
  const omega = TAU * (1.5 + 1.1 * squash(g(0)));
  cells.forEach((c, i) => {
    const u = nx > 1 ? ((c.gx + 0.5) / nx) * 2 - 1 : 0, v = ny > 1 ? ((c.gy + 0.5) / ny) * 2 - 1 : 0;    // -1..1 across and down
    amp[i] = 0.36 * squash(1.2 * (g(1) + g(2) * u + g(3) * v + g(4) * u * v + g(5) * (u * u - 0.4)));
    phase[i] = 2.6 * (g(6) + g(7) * u + g(8) * v + g(9) * u * v + g(10) * sine(Math.PI * u) + g(11) * sine(TAU * u));
    lean[i] = 0.62 * squash(1.2 * (g(12) + g(13) * u + g(14) * v + g(15) * u * v + g(16) * (v * v - 0.4) + g(17) * (u * u - 0.4)));
    when[i] = 2.6 * (g(18) + g(19) * u + g(20) * v + g(21) * u * v + g(22) * sine(Math.PI * u) + g(23) * sine(TAU * u));
  });
  return { omega, amp, phase, lean, when };
}

export class Creature {
  constructor(body, genes, world = 'grass') {
    this.body = body; this.world = WORLDS[world]; this.brain = wire(body, genes);
    const { nodes, cells, size } = body, n = nodes.length; this.n = n; this.t = 0;
    const cx = nodes.reduce((s, p) => s + p.x, 0) / n, low = Math.max(...nodes.map(p => p.y));
    this.x = Float64Array.from(nodes, p => p.x - cx); this.y = Float64Array.from(nodes, p => low - p.y + 1);     // y is up now
    this.px = this.x.slice(); this.py = this.y.slice(); this.w = Float64Array.from(nodes, p => 1 / Math.max(0.25, p.m));
    this.touch = new Uint8Array(n);
    // springs: sides are shared between neighbouring cells, diagonals aren't
    const side = new Map(), S = []; const add = (a, b, cell, kind) => { const k = a < b ? a * 4096 + b : b * 4096 + a; if (kind < 2 && side.has(k)) { side.get(k).cells.push(cell); return; } const s = { a, b, kind, cells: [cell], rest: 0 }; S.push(s); if (kind < 2) side.set(k, s); };
    cells.forEach((c, i) => { const [p, q, r, s] = c.n; add(p, q, i, 0); add(s, r, i, 0); add(p, s, i, 1); add(q, r, i, 1); add(p, r, i, 2); add(q, s, i, 3); });
    this.S = S; this.size = size; const m = S.length;
    this.sa = Int32Array.from(S, s => s.a); this.sb = Int32Array.from(S, s => s.b); this.kind = Uint8Array.from(S, s => s.kind); this.rest = new Float64Array(m);
    this.c1 = Int32Array.from(S, s => s.cells[0]); this.c2 = Int32Array.from(S, s => s.cells[1] ?? s.cells[0]);
    this.ka = Float64Array.from(S, s => (0.46 * this.w[s.a]) / (this.w[s.a] + this.w[s.b])); this.kb = Float64Array.from(S, s => (0.46 * this.w[s.b]) / (this.w[s.a] + this.w[s.b]));
    this.wide = new Float64Array(cells.length); this.tall = new Float64Array(cells.length); this.skew = new Float64Array(cells.length);
    this.fallen = false;
  }

  step() {
    const dt = 1 / HZ, { x, y, px, py, n, sa, sb, rest, kind, c1, c2, wide, tall, skew, size, touch } = this, W = this.world, B = this.brain;
    this.t += dt; const wake = Math.min(1, Math.max(0, (this.t - 0.25) / 0.6)), wt = B.omega * this.t;
    for (let i = 0; i < wide.length; i++) { const k = B.amp[i] * sine(wt + B.phase[i]) * wake; wide[i] = size * (1 - k * 0.75); tall[i] = size * (1 + k); skew[i] = size * B.lean[i] * sine(wt + B.when[i]) * wake; }
    for (let i = 0; i < rest.length; i++) { const a = c1[i], b = c2[i], k = kind[i]; rest[i] = k === 0 ? (wide[a] + wide[b]) / 2 : k === 1 ? (tall[a] + tall[b]) / 2 : Math.sqrt(sq(wide[a] + (k === 2 ? skew[a] : -skew[a])) + sq(tall[a])); }
    const g = G * W.g * dt * dt, drag = 0.999;
    for (let i = 0; i < n; i++) { let vx = (x[i] - px[i]) * drag, vy = (y[i] - py[i]) * drag; const v = Math.sqrt(vx * vx + vy * vy); if (v > 22) { vx *= 22 / v; vy *= 22 / v; } px[i] = x[i]; py[i] = y[i]; x[i] += vx; y[i] += vy - g; }
    const ka = this.ka, kb = this.kb, m = rest.length, flat = W.flat;
    for (let it = 0; it < 8; it++) {
      for (let i = 0; i < m; i++) {
        const a = sa[i], b = sb[i], xa = x[a], ya = y[a], xb = x[b], yb = y[b], dx = xb - xa, dy = yb - ya, d = Math.sqrt(dx * dx + dy * dy) + 1e-9, k = 1 - rest[i] / d, p = k * ka[i], q = k * kb[i];
        x[a] = xa + dx * p; y[a] = ya + dy * p; x[b] = xb - dx * q; y[b] = yb - dy * q;
      }
      if (it % 2 === 0) { if (flat) { for (let i = 0; i < n; i++) if (y[i] < 0) y[i] = 0; } else for (let i = 0; i < n; i++) { const h = W.ground(x[i]); if (y[i] < h) y[i] = h; } }
    }
    for (let i = 0; i < n; i++) {
      const h = W.ground(x[i]); touch[i] = 0;
      if (y[i] <= h + 0.05) { // friction holds a foot unless it is pushed harder than it is pressed
        const slope = (W.ground(x[i] + 2) - W.ground(x[i] - 2)) / 4;
        if (slope > 1.5) { x[i] = px[i]; } y[i] = Math.max(y[i], W.ground(x[i]));
        const slide = x[i] - px[i], press = g + Math.max(0, py[i] - y[i] + g), hold = press * W.grip * 3.2; touch[i] = 1;
        x[i] = Math.abs(slide) <= hold ? px[i] + slide * 0.02 : x[i] - Math.sign(slide) * hold; if (py[i] < y[i]) py[i] = y[i] - (y[i] - py[i]) * 0.2;
      }
      // the material itself is a little lossy
    }
    this.#calm();
  }
  // take the ringing out of the jelly without slowing the whole animal down
  #calm() {
    const { x, y, px, py, sa, sb, kind } = this;
    for (let i = 0; i < sa.length; i++) { if (kind[i] > 1) continue; const a = sa[i], b = sb[i], dx = x[b] - x[a], dy = y[b] - y[a], d2 = dx * dx + dy * dy || 1, rv = ((x[b] - px[b] - x[a] + px[a]) * dx + (y[b] - py[b] - y[a] + py[a]) * dy) / d2 * 0.06; px[a] -= dx * rv; py[a] -= dy * rv; px[b] += dx * rv; py[b] += dy * rv; }
  }
  get at() { let s = 0; for (let i = 0; i < this.n; i++) s += this.x[i]; return s / this.n; }
  get height() { let s = 0; for (let i = 0; i < this.n; i++) s += this.y[i]; return s / this.n; }
}

/**
 * One attempt. `far` is how many metres it got. `score` is what learning goes by: the
 * same, but worth up to 45% less if the creature spends its time lying down.
 */
export function attempt(body, genes, world, seconds = LIFE) {
  const c = new Creature(body, genes, world), W = WORLDS[world], steps = Math.round(seconds * HZ), settle = Math.round(0.9 * HZ), tall = c.height; let from = 0, up = 0, n = 0;
  for (let i = 0; i < steps; i++) { c.step(); if (i === settle) from = c.at; if (i > settle && i % 15 === 0) { up += Math.min(1, (c.height - W.ground(c.at)) / (tall * 0.82)); n++; } }
  const far = (c.at - from) / METRE; if (!Number.isFinite(far) || Math.abs(far) > 200) return { far: 0, score: -10 };
  return { far, score: far > 0 ? far * (0.55 + 0.45 * Math.max(0, up / n)) : far };
}
