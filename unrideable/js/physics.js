// Position-based dynamics, many small substeps. A drawn tube becomes a string of
// particles held by two kinds of constraint:
//   stretch: distance between neighbours. Never gives until it tears.
//   bend:    sideways offset of the middle one of three neighbours. Gives past its
//            yield point, then keeps the new shape. That is what makes a bad frame
//            fold instead of bounce.
// (Bending can't be a distance between every second particle: that has zero
// stiffness exactly when the tube is straight, and every frame sags like rope.)
import { SPACING, WHEEL_R, REAR, FRONT, analyse } from './build.js';
import { COURSES, PPM } from './stage.js';
import { hyp, sine, cosine, angle } from './exact.js';

export const DT = 1 / 60;
const SUB = 20;
const ITER = 2;
const GRAVITY = 900;
const START_X = -3.3 * PPM;
const RIM = [-3, -2, -1, 0, 1, 2, 3].map(k => [sine(k * 0.2), cosine(k * 0.2)]);   // where on its edge a wheel is asked whether it touches

const RIDER = 10.8;               // rider mass; loads are measured in rider weights
const UNIT = 1 / (GRAVITY * RIDER);
// All in rider weights (moments: x 100 units).
export const STEEL = {
  bend: 3.9,     // moment a tube shrugs off before it takes a permanent bend
  weld: 24,      // same for a brazed corner
  snap: 60,      // pull that tears a tube apart
};
const AIR = 0.0036;               // how much the wind takes, for somebody sitting straight up
const TYRE = 0.07;               // share of a dent pushed back per substep: air, not steel
const PULL = (DT / SUB) ** 2 * GRAVITY * RIDER;  // one rider weight, as a per-substep impulse

export class Ride {
  constructor(drawing, course = 'stage') {
    this.drawing = drawing; this.course = COURSES[course]; this.g = GRAVITY * this.course.g;
    this.report = analyse(drawing);
    this.nodes = [];
    this.links = [];
    this.bends = [];
    this.time = 0;
    this.events = [];
    this.over = false;
    this.offroad = false;
    this.ground = this.course.ground;
    this.snaps = 0;
    this.maxBend = 0;
    this.maxM = 0;
    this.still = 0;
    this.fallen = 0;
    this.crank = 0;
    this.drag = 0;
    this.#frame();
    this.#rider();
  }

  node(x, y, mass, r = 3) {
    const n = { x, y, px: x, py: y, vx: 0, vy: 0, w: 1 / mass, r };
    this.nodes.push(n);
    return n;
  }

  link(a, b, o) {
    const l = { a, b, rest: hyp(a.x - b.x, a.y - b.y), stiff: 1, yield: Infinity, tear: Infinity, kind: 'tube', load: 0, sum: 0, dead: false, ...o };
    this.links.push(l);
    return l;
  }

  bend(a, b, c, o) {
    const dx = c.x - a.x, dy = c.y - a.y, l = hyp(dx, dy) || 1e-6;
    const s = Math.max(0, Math.min(1, ((b.x - a.x) * dx + (b.y - a.y) * dy) / (l * l)));
    const rest = ((b.x - a.x) * -dy + (b.y - a.y) * dx) / l;
    const size = Math.max(12, Math.min(hyp(b.x - a.x, b.y - a.y), hyp(b.x - c.x, b.y - c.y)));
    const l3 = { a, b, c, s, rest, size, stiff: 1, yield: STEEL.bend, tear: 1.5, load: 0, sum: 0, bent: 0, dead: false, ...o };
    this.bends.push(l3);
    return l3;
  }

  #frame() {
    const { frame } = this.report;
    const ground = this.ground(START_X);
    const dx = START_X - REAR.x, dy = ground - (REAR.y + WHEEL_R) - 2;
    this.origin = { dx, dy };
    const at = p => [p.x + dx, p.y + dy];

    this.joint = new Map();
    frame.joints.forEach((j, i) => {
      const hub = j.kind === 'rear' || j.kind === 'front';
      const n = this.node(...at(j), hub ? 3 : 1.4, hub ? WHEEL_R : 5);
      n.hub = hub; n.kind = j.kind;
      this.joint.set(i, n);
    });
    const byKind = k => { const i = frame.joints.findIndex(j => j.kind === k); return i < 0 ? null : this.joint.get(i); };
    this.rear = byKind('rear'); this.front = byKind('front');
    this.wheels = [this.rear, this.front].map(n => Object.assign(n, { a: 0, om: 0, wheel: true, grounded: false }));

    // tubes, resampled so they can bend anywhere along their length
    this.tubes = [];
    const near = new Map();           // joint node -> first node along each tube, for the welds
    const remember = (j, n) => { if (!near.has(j)) near.set(j, []); near.get(j).push(n); };
    for (const [ia, ib] of frame.edges) {
      const a = this.joint.get(ia), b = this.joint.get(ib);
      const len = hyp(a.x - b.x, a.y - b.y);
      const n = Math.max(1, Math.round(len / SPACING));
      const run = [a];
      const stout = a.hub || b.hub ? 2.1 : 1;   // forks and stays are built heavier
      for (let k = 1; k < n; k++) run.push(this.node(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n, 0.9, 4));
      run.push(b);
      for (let k = 1; k < run.length; k++) this.link(run[k - 1], run[k], { tear: STEEL.snap });
      for (let k = 2; k < run.length; k++) this.bend(run[k - 2], run[k - 1], run[k], { yield: STEEL.bend * stout });
      remember(a, run[1]); remember(b, run[run.length - 2]);
      this.tubes.push(run);
    }
    // Welds: brace each joint so corners hold their angle. Only tubes that are
    // angular neighbours are tied, one constraint per corner; tying every pair
    // makes the welds fight each other the moment one of them yields.
    for (const [joint, list] of near) {
      const fan = [...new Set(list)].map(n => ({ n, a: angle(n.y - joint.y, n.x - joint.x) })).sort((p, q) => p.a - q.a);
      if (fan.length < 2) continue;
      const corners = fan.map((p, i) => {
        const q = fan[(i + 1) % fan.length];
        return { p: p.n, q: q.n, gap: i + 1 < fan.length ? q.a - p.a : q.a - p.a + 2 * Math.PI };
      }).sort((p, q) => p.gap - q.gap).slice(0, fan.length - 1);
      for (const { p, q, gap } of corners) {
        if (gap > 2.1 && gap < 4.2) this.bend(p, joint, q, {});
        else this.link(p, q, { kind: 'weld', yield: STEEL.weld, tear: 60 });
      }
    }
    this.saddle = this.report.saddle ? byKind('saddle') : null;
    this.bars = this.report.bars ? byKind('bars') : null;
    if (this.report.direct) this.pedals = this.report.direct === 'front' ? this.front : this.rear;   // cranks bolted straight to an axle
    else { this.pedals = byKind('pedals'); if (this.pedals) this.pedals.loose = !this.report.pedals; }
  }

  #rider() {
    // sit on the saddle; without one, on whatever sticks up highest between the wheels
    let seat = this.saddle;
    if (!seat) {
      const parts = this.nodes.filter(n => !n.hub && n !== this.bars && n !== this.pedals);
      seat = parts.sort((a, b) => a.y - b.y)[0] || this.rear;
      this.events.push({ t: 0, what: 'no-saddle' });
    }
    this.seat = seat;
    const hx = seat.x, hy = seat.y - 9;
    const reach = this.bars ? hyp(this.bars.x - hx, this.bars.y - hy) : Infinity;
    const lean = this.bars ? Math.max(-26, Math.min(74, (this.bars.x - hx) * 0.42)) : 12;
    this.hip = this.node(hx, hy, 6, 10);
    this.chest = this.node(hx + lean, hy - Math.sqrt(Math.max(400, 86 * 86 - lean * lean)), 4, 14);
    this.head = this.node(this.chest.x + 13, this.chest.y - 30, 0.8, 15);
    this.body = [this.hip, this.chest, this.head];
    this.link(this.hip, this.chest, { kind: 'body' });
    this.link(this.chest, this.head, { kind: 'body' });
    this.link(this.hip, this.head, { kind: 'body', stiff: 0.5 });
    this.grip = [];
    const hold = (a, b, o) => { const l = this.link(a, b, { kind: 'grip', ...o }); this.grip.push(l); return l; };
    hold(this.hip, seat, { tear: this.saddle ? 15 : 4.5, slack: 5 });   // a bare tube is hard to stay on
    // arms can only reach so far
    this.canReach = reach < 190;
    if (this.bars && this.canReach) {
      hold(this.chest, this.bars, { tear: 14, stiff: 0.5 });
      hold(this.hip, this.bars, { tear: 14, stiff: 0.25 });
    } else {
      // no handlebars: core strength only, so any real bump is trouble
      const brace = [this.rear, this.front].sort((p, q) => hyp(p.x - hx, p.y - hy) - hyp(q.x - hx, q.y - hy))[0];
      hold(this.chest, brace, { tear: 9, stiff: 0.3 });
      this.events.push({ t: 0, what: this.bars ? 'bars-too-far' : 'no-hands' });
    }
    // legs: does a foot reach the pedals?
    this.legs = !!this.pedals && hyp(this.pedals.x - hx, this.pedals.y - hy) < 238;
    if (this.pedals && !this.legs) this.events.push({ t: 0, what: 'pedals-too-far' });
  }

  get riding() { return !this.fallen; }
  get metres() { return (this.hip.x / PPM); }

  say(what) { if (!this.events.some(e => e.what === what)) { this.events.push({ t: this.time, m: Math.max(0, this.metres), what }); this.onevent?.(what); } }

  fall(why) {
    if (this.fallen) return;
    this.fallen = this.time || 1e-6;
    this.cause = this.offroad ? 'cliff' : why;
    for (const g of this.grip) g.dead = true;
    this.say('fall');
  }

  // The inner loop runs 1,200 times a second for every rider in a race, so its numbers live
  // in flat arrays. The objects everything else looks at are brought up to date once a step.
  #flat() {
    const N = this.nodes, L = this.links, B = this.bends, f = (list, k) => Float64Array.from(list, k), i = (list, k) => Int32Array.from(list, k); N.forEach((n, k) => { n.i = k; });
    this.F = {
      X: f(N, n => n.x), Y: f(N, n => n.y), PX: f(N, n => n.x), PY: f(N, n => n.y), VX: f(N, n => n.vx), VY: f(N, n => n.vy), W: f(N, n => n.w), R: f(N, n => n.r), on: new Uint8Array(N.length), NX: new Float64Array(N.length), NY: new Float64Array(N.length),
      la: i(L, l => l.a.i), lb: i(L, l => l.b.i), rest: f(L, l => l.rest), stiff: f(L, l => l.stiff), most: f(L, l => l.yield * PULL), slack: f(L, l => l.slack || 0), lf: new Float64Array(L.length), ls: new Float64Array(L.length), ld: new Uint8Array(L.length), lw: new Uint8Array(L.length),
      ba: i(B, t => t.a.i), bb: i(B, t => t.b.i), bc: i(B, t => t.c.i), bs: f(B, t => t.s), br: f(B, t => t.rest), bk: f(B, t => t.stiff), bm: f(B, t => (t.yield * 100 * PULL) / t.size), size: f(B, t => t.size), bf: new Float64Array(B.length), bt: new Float64Array(B.length), bd: new Uint8Array(B.length), bw: new Uint8Array(B.length),
    };
  }

  #drive(h) {
    const { drive } = this.report, { VX } = this.F;
    let target = null;
    if (this.riding && this.legs && !this.pedals.loose && !this.chainOff) {
      if (drive === 'rear' || drive === 'both') target = this.rear;
      else if (drive === 'front') target = this.front;
    }
    const v = (VX[this.rear.i] + VX[this.front.i]) / 2;
    if (target) {
      const goal = this.course.pace;
      const torque = Math.max(0, Math.min(1, (goal - v) / 160)) * 85 * this.course.push;
      if (target.om * WHEEL_R < goal * 1.5) target.om += torque * h * 1.4;
    }
    // the starter gives everyone the same shove
    if (this.time < 1.2 && v < 230) for (let i = 0; i < VX.length; i++) VX[i] += 210 * h;
    if (this.chainOff) this.front.om *= 1 - 14 * h;   // a loose chain wraps itself round the hub
    this.pedalling = !!target;
    this.crank += (target ? target.om * 0.42 : this.riding && this.legs ? 7 : 0) * h;
  }

  #touchWheel(n) {
    const { X, Y, R, on, NX, NY } = this.F, G = this.ground, i = n.i, x0 = X[i], y0 = Y[i], r = R[i]; n.grounded = false;
    if (y0 + r + 14 < G(x0)) return;
    // a wheel touches wherever its rim is deepest, not just at the bottom
    let pen = 0, nx = 0, ny = 0;
    for (let k = 0; k < 7; k++) {
      const x = x0 + r * RIM[k][0], p = y0 + r * RIM[k][1] - G(x);
      if (p <= pen) continue;                         // a slope can only make it shallower
      const s = (G(x + 3) - G(x - 3)) / 6, l = Math.sqrt(s * s + 1), depth = p / l;
      if (depth > pen) { pen = depth; nx = s / l; ny = -1 / l; }
    }
    if (!pen) return;
    n.grounded = true; pen *= TYRE; X[i] = x0 + nx * pen; Y[i] = y0 + ny * pen; on[i] = 1; NX[i] = nx; NY[i] = ny;
  }

  // Whatever the capped tubes could not resist becomes their new shape. (Return
  // mapping. Nudging the rest shape by hand from last frame's load overshoots,
  // because steel at yield is only 0.01 units away from steel at rest.)
  #flow() {
    const { X, Y, la, lb, rest, lw, ba, bb, bc, bs, br, bw } = this.F;
    for (let i = 0; i < lw.length; i++) if (lw[i]) {
      lw[i] = 0; const l = this.links[i]; if (l.dead) continue;
      const dx = X[lb[i]] - X[la[i]], dy = Y[lb[i]] - Y[la[i]], d = Math.sqrt(dx * dx + dy * dy);
      l.bent = (l.bent || 0) + Math.abs(d - rest[i]) / rest[i]; rest[i] = Math.max(4, d);
    }
    for (let i = 0; i < bw.length; i++) if (bw[i]) {
      bw[i] = 0; const t = this.bends[i]; if (t.dead) continue;
      const a = ba[i], b = bb[i], c = bc[i], dx = X[c] - X[a], dy = Y[c] - Y[a], d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      const now = ((X[b] - X[a]) * -dy + (Y[b] - Y[a]) * dx) / d;
      t.bent += Math.abs(now - br[i]) / t.size; br[i] = now;
      bs[i] = Math.max(0, Math.min(1, ((X[b] - X[a]) * dx + (Y[b] - Y[a]) * dy) / (d * d)));
    }
  }

  step() {
    if (this.over) return;
    if (!this.F) this.#flat();
    const h = DT / SUB, fall = this.g * h, damp = 1 - 0.02 * h, G = this.ground, { wheels } = this;
    const { X, Y, PX, PY, VX, VY, W, R, on, NX, NY, la, lb, rest, stiff, most, slack, lf, ls, ld, lw, ba, bb, bc, bs, br, bk, bm, size, bf, bt, bd, bw } = this.F, n = X.length, m = la.length, q = ba.length;
    this.time += DT; ls.fill(0); bt.fill(0); let scraped = false;
    // air: a rider bolt upright is a sail, one bent over low handlebars hardly notices
    const c = this.chest.i, up = Math.max(0.25, Math.min(1, (Y[this.hip.i] - Y[c]) / 86 - Math.max(0, X[c] - X[this.hip.i]) / 150)); VX[c] *= 1 - Math.min(0.5, AIR * up * Math.abs(VX[c]) * DT);
    for (let sub = 0; sub < SUB; sub++) {
      this.#drive(h);
      for (let i = 0; i < n; i++) { VY[i] += fall; PX[i] = X[i]; PY[i] = Y[i]; X[i] += VX[i] * h; Y[i] += VY[i] * h; }
      lf.fill(0); bf.fill(0);
      for (let it = 0; it < ITER; it++) {
        // stretch
        for (let i = 0; i < m; i++) {
          if (ld[i]) continue;
          const a = la[i], b = lb[i], dx = X[b] - X[a], dy = Y[b] - Y[a], d = Math.sqrt(dx * dx + dy * dy) || 1e-6; let err = d - rest[i]; const s = slack[i];
          if (s) err = err > s ? err - s : err < -s ? err + s : 0;
          let f = (err * stiff[i]) / (W[a] + W[b]); const cap = most[i];                 // how hard the tube is pulling
          if (cap < Infinity) { const want = lf[i] + f, total = want > cap ? cap : want < -cap ? -cap : want; f = total - lf[i]; if (total !== want) lw[i] = 1; lf[i] = total; }   // it can only push back so hard
          ls[i] += f; const k = f / d, ka = k * W[a], kb = k * W[b]; X[a] += dx * ka; Y[a] += dy * ka; X[b] -= dx * kb; Y[b] -= dy * kb;
        }
        // bend
        for (let i = 0; i < q; i++) {
          if (bd[i]) continue;
          const a = ba[i], b = bb[i], c = bc[i], s = bs[i], u = 1 - s, dx = X[c] - X[a], dy = Y[c] - Y[a], l = Math.sqrt(dx * dx + dy * dy) || 1e-6, nx = -dy / l, ny = dx / l;
          const e = (X[b] - X[a]) * nx + (Y[b] - Y[a]) * ny - br[i], want = bf[i] + (e * bk[i]) / (W[b] + u * u * W[a] + s * s * W[c]), cap = bm[i], total = want > cap ? cap : want < -cap ? -cap : want, k = total - bf[i];
          if (total !== want) bw[i] = 1; bf[i] = total; bt[i] += k * size[i];              // ... and here, the bending moment
          const kb = k * W[b], ka = k * u * W[a], kc = k * s * W[c]; X[b] -= nx * kb; Y[b] -= ny * kb; X[a] += nx * ka; Y[a] += ny * ka; X[c] += nx * kc; Y[c] += ny * kc;
        }
      }
      this.#flow();
      this.#touchWheel(wheels[0]); this.#touchWheel(wheels[1]);
      for (let i = 0; i < n; i++) {
        if (i === wheels[0].i || i === wheels[1].i) continue;
        const pen = (Y[i] - G(X[i])) * 0.98 + R[i]; if (pen <= 0) continue; scraped = true;
        const s = (G(X[i] + 3) - G(X[i] - 3)) / 6, l = Math.sqrt(s * s + 1), nx = s / l, ny = -1 / l; X[i] += nx * pen; Y[i] += ny * pen; on[i] = 1; NX[i] = nx; NY[i] = ny;
      }
      for (let i = 0; i < n; i++) {
        let vx = ((X[i] - PX[i]) / h) * damp, vy = ((Y[i] - PY[i]) / h) * damp;
        if (on[i]) {
          on[i] = 0; const nx = NX[i], ny = NY[i], tx = -ny, ty = nx, vt = vx * tx + vy * ty, vn = vx * nx + vy * ny;
          if (vn < 0) { vx -= nx * vn; vy -= ny * vn; }
          const w = wheels[0].i === i ? wheels[0] : wheels[1].i === i ? wheels[1] : null;
          if (w) { // rubber: rim speed and road speed pull each other together
            const slip = vt - w.om * w.r; vx -= tx * slip * 0.09; vy -= ty * slip * 0.09; w.om += (slip * 0.35) / w.r; w.om *= 0.99995;
          } else { vx -= tx * vt * 0.06; vy -= ty * vt * 0.06; }
        }
        VX[i] = vx; VY[i] = vy;
      }
      // Internal friction of the metal. Only removes motion that deforms the frame, so
      // the bike still rolls and tumbles freely, but it can't ring like a tuning fork.
      for (let i = 0; i < m; i++) {
        if (ld[i]) continue;
        const a = la[i], b = lb[i], dx = X[b] - X[a], dy = Y[b] - Y[a], d = Math.sqrt(dx * dx + dy * dy) || 1e-6, nx = dx / d, ny = dy / d, k = (((VX[b] - VX[a]) * nx + (VY[b] - VY[a]) * ny) * 0.25) / (W[a] + W[b]), ka = k * W[a], kb = k * W[b];
        VX[a] += nx * ka; VY[a] += ny * ka; VX[b] -= nx * kb; VY[b] -= ny * kb;
      }
      for (let i = 0; i < q; i++) {
        if (bd[i]) continue;
        const a = ba[i], b = bb[i], c = bc[i], s = bs[i], u = 1 - s, dx = X[c] - X[a], dy = Y[c] - Y[a], d = Math.sqrt(dx * dx + dy * dy) || 1e-6, nx = -dy / d, ny = dx / d;
        const k = (((VX[b] - u * VX[a] - s * VX[c]) * nx + (VY[b] - u * VY[a] - s * VY[c]) * ny) * 0.35) / (W[b] + u * u * W[a] + s * s * W[c]), kb = k * W[b], ka = k * u * W[a], kc = k * s * W[c];
        VX[b] -= nx * kb; VY[b] -= ny * kb; VX[a] += nx * ka; VY[a] += ny * ka; VX[c] += nx * kc; VY[c] += ny * kc;
      }
      wheels[0].a += wheels[0].om * h; wheels[1].a += wheels[1].om * h;
    }
    for (let i = 0; i < n; i++) { const o = this.nodes[i]; o.x = X[i]; o.y = Y[i]; o.vx = VX[i]; o.vy = VY[i]; }
    if (scraped && this.riding && !this.won) this.drag += DT;          // some part of it is along the road that shouldn't be
    this.#damage();
    this.#referee();
    for (let i = 0; i < m; i++) if (this.links[i].dead) ld[i] = 1;
    for (let i = 0; i < q; i++) if (this.bends[i].dead) bd[i] = 1;
  }

  #damage() {
    const h = DT / SUB, toForce = UNIT / (SUB * h * h), { ls } = this.F;
    // steel feels sustained load, not single-substep jitter, so both use a running mean
    for (let i = 0; i < this.links.length; i++) {
      const l = this.links[i]; if (l.dead) continue;
      l.load += (ls[i] * toForce - l.load) * 0.4;
      const load = Math.abs(l.load);
      if (load > l.tear) {
        l.dead = true;
        if (l.kind === 'tube') { this.snaps++; this.say('snap'); this.onsnap?.(l); }
        if (l.kind === 'grip') this.fall('thrown');
      }
    }
    for (const t of this.bends) {
      if (t.dead) continue;
      if (this.riding && t.bent > this.maxBend) this.maxBend = t.bent;   // what broke before the fall, not because of it
      if (t.bent > 0.25 && this.riding) this.say('bend');
      if (t.bent > t.tear) t.dead = true;
    }
  }

  #referee() {
    const R = this.report, K = this.course;
    const m = this.metres, before = this.lastM ?? m; this.lastM = m;
    if (this.riding) this.maxM = Math.max(this.maxM, m);
    const speed = hyp(this.hip.vx, this.hip.vy);

    if (this.riding) {
      const wb = hyp(this.front.x - this.rear.x, this.front.y - this.rear.y);
      const gy = this.ground(this.hip.x);
      if (this.head.y > this.ground(this.head.x) - 20) this.fall('head');
      else if (this.hip.y > gy - 26 || this.seat.y > this.ground(this.seat.x) - 14 || (this.bars && this.bars.y > this.ground(this.bars.x) - 16)) this.fall('grounded');
      else if (wb > 520) this.fall('split');
      else if (wb < 150) this.fall('folded');
      else {
        const lean = angle(this.chest.x - this.hip.x, this.hip.y - this.chest.y);
        if (Math.abs(lean) > 1.75) this.fall('over');
      }
    }
    // the hairpin asks one question: can this thing turn?
    if (this.riding && K.hairpin && !this.turned && this.front.x / PPM > K.hairpin) {
      this.turned = true;
      if (!R.steer.ok || R.drive === 'both') { this.offroad = true; this.ground = K.cliff; this.say('straight-on'); }
      else if (R.drive === 'front' && !R.direct) { this.chainOff = true; this.say('chain-off'); }
      else this.say('turned');
    }
    if (this.offroad && this.riding && this.hip.x > K.edge + 40 && this.hip.y > K.ground(K.edge) + 60) this.fall('cliff');
    if (this.riding && Math.max(this.rear.y, this.front.y) > K.sea) { this.say('splash'); this.fall('water'); }
    if (this.riding && m >= K.finish && !this.won) { this.won = true; this.clock = this.time - DT * (m > before ? (m - K.finish) / (m - before) : 0); this.say('finish'); }
    if (this.won && m > K.finish + 7) this.over = true;

    // too slow for too long, and the broom wagon comes
    this.crawl = this.riding && !this.won && this.time > 4 && this.hip.vx < 105 ? (this.crawl || 0) + DT : 0;
    if (this.crawl > 5) { this.cause = 'broom'; this.say('broom'); this.over = true; }
    if (speed < 14) this.still += DT; else this.still = 0;
    if (this.still > (this.fallen ? 0.8 : 1.8)) { if (this.riding && !this.won) this.cause ||= 'stopped'; this.over = true; }
    if (this.fallen && this.time - this.fallen > (this.offroad ? 6 : 4.5)) this.over = true;
    if (this.time > 75) this.over = true;
  }

  get result() {
    const K = this.course; return { metres: this.won ? K.finish : Math.max(0, Math.min(this.offroad ? K.hairpin + 3 : K.finish, this.maxM)), won: !!this.won, cause: this.cause || (this.won ? 'finish' : 'stopped'), snaps: this.snaps, time: this.won ? this.clock : this.time, events: this.events };
  }
}

export function simulate(drawing, course = 'stage', max = 75) {
  const r = new Ride(drawing, course);
  while (!r.over && r.time < max) r.step();
  return r;
}
