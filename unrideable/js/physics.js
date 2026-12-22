// Position-based dynamics, many small substeps. A drawn tube becomes a string of
// particles held by two kinds of constraint:
//   stretch: distance between neighbours. Never gives until it tears.
//   bend:    sideways offset of the middle one of three neighbours. Gives past its
//            yield point, then keeps the new shape. That is what makes a bad frame
//            fold instead of bounce.
// (Bending can't be a distance between every second particle: that has zero
// stiffness exactly when the tube is straight, and every frame sags like rope.)
import { SPACING, WHEEL_R, REAR, FRONT, analyse } from './build.js';
import { groundY, cliffY, normal, PPM, HAIRPIN_M, FINISH_M, EDGE_X } from './stage.js';

export const DT = 1 / 60;
const SUB = 20;
const ITER = 2;
const GRAVITY = 900;
const START_X = -3.3 * PPM;

const RIDER = 10.8;               // rider mass; loads are measured in rider weights
const UNIT = 1 / (GRAVITY * RIDER);
// All in rider weights (moments: x 100 units).
export const STEEL = {
  bend: 3.9,     // moment a tube shrugs off before it takes a permanent bend
  weld: 24,      // same for a brazed corner
  snap: 60,      // pull that tears a tube apart
};
const TYRE = 0.07;               // share of a dent pushed back per substep: air, not steel
const PULL = (DT / SUB) ** 2 * GRAVITY * RIDER;  // one rider weight, as a per-substep impulse
const hyp = Math.hypot;

// A tube can only push back so hard. Ask for more and it gives you its limit.
function cap(c, f, max) {
  const total = Math.max(-max, Math.min(max, c.f + f));
  const allowed = total - c.f;
  if (total !== c.f + f) c.flows = true;
  c.f = total;
  return allowed;
}

export class Ride {
  constructor(drawing) {
    this.drawing = drawing;
    this.report = analyse(drawing);
    this.nodes = [];
    this.links = [];
    this.bends = [];
    this.time = 0;
    this.events = [];
    this.over = false;
    this.offroad = false;
    this.ground = groundY;
    this.snaps = 0;
    this.maxBend = 0;
    this.maxM = 0;
    this.still = 0;
    this.fallen = 0;
    this.crank = 0;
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
    const ground = groundY(START_X);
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
      const fan = [...new Set(list)].map(n => ({ n, a: Math.atan2(n.y - joint.y, n.x - joint.x) })).sort((p, q) => p.a - q.a);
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
    this.pedals = byKind('pedals');
    if (this.report.direct) {         // cranks bolted straight to an axle
      this.nodes.splice(this.nodes.indexOf(this.pedals), 1);
      this.pedals = this.report.direct === 'front' ? this.front : this.rear;
    } else if (this.pedals) this.pedals.loose = !this.report.pedals;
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

  #drive(h) {
    const { drive } = this.report;
    let target = null;
    if (this.riding && this.legs && !this.pedals.loose && !this.chainOff) {
      if (drive === 'rear' || drive === 'both') target = this.rear;
      else if (drive === 'front') target = this.front;
    }
    const v = (this.rear.vx + this.front.vx) / 2;
    if (target) {
      const goal = 520;
      const torque = Math.max(0, Math.min(1, (goal - v) / 160)) * 85;
      if (target.om * WHEEL_R < goal * 1.5) target.om += torque * h * 1.4;
    }
    // the starter gives everyone the same shove
    if (this.time < 1.2 && v < 230) for (const n of this.nodes) n.vx += 210 * h;
    if (this.chainOff) this.front.om *= 1 - 14 * h;   // a loose chain wraps itself round the hub
    this.pedalling = !!target;
    this.crank += (target ? target.om * 0.42 : this.riding && this.legs ? 7 : 0) * h;
  }

  #collide(n) {
    const G = this.ground;
    let pen = 0, N = null;
    if (n.wheel) {
      n.grounded = false;
      if (n.y + n.r + 14 < G(n.x)) return;
      // a wheel touches wherever its rim is deepest, not just at the bottom
      for (let k = -3; k <= 3; k++) {
        const t = k * 0.2, sx = Math.sin(t), sy = Math.cos(t);
        const p = n.y + n.r * sy - G(n.x + n.r * sx);
        const M = normal(n.x + n.r * sx, G);
        const depth = p * -M.y;
        if (depth > pen) { pen = depth; N = M; }
      }
      if (!N) return;
      n.grounded = true;
      pen *= TYRE;
    } else {
      pen = (n.y - G(n.x)) * 0.98 + n.r;
      if (pen <= 0) return;
      N = normal(n.x, G);
    }
    n.x += N.x * pen; n.y += N.y * pen;
    n.contact = N;
  }

  #friction(n) {
    const N = n.contact;
    if (!N) return;
    n.contact = null;
    const T = { x: -N.y, y: N.x };
    const vt = n.vx * T.x + n.vy * T.y;
    const vn = n.vx * N.x + n.vy * N.y;
    if (vn < 0) { n.vx -= N.x * vn; n.vy -= N.y * vn; }
    if (n.wheel) {
      // rubber: rim speed and road speed pull each other together
      const slip = vt - n.om * n.r;
      const grip = 0.09;
      n.vx -= T.x * slip * grip; n.vy -= T.y * slip * grip;
      n.om += (slip * 0.35) / n.r;
      n.om *= 0.99995;
    } else {
      const f = Math.min(1, 0.06);
      n.vx -= T.x * vt * f; n.vy -= T.y * vt * f;
    }
  }

  #solve(l) {
    if (l.dead) return;
    const { a, b } = l;
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = hyp(dx, dy) || 1e-6;
    let err = d - l.rest;
    if (l.slack) err = err > l.slack ? err - l.slack : err < -l.slack ? err + l.slack : 0;
    const w = a.w + b.w;
    let f = (err * l.stiff) / w;      // constraint impulse: how hard the tube is pulling
    if (l.yield < Infinity) f = cap(l, f, l.yield * PULL);
    l.sum += f;
    const k = f / d;
    a.x += dx * k * a.w; a.y += dy * k * a.w;
    b.x -= dx * k * b.w; b.y -= dy * k * b.w;
  }

  #solveBend(t) {
    if (t.dead) return;
    const { a, b, c, s } = t;
    const dx = c.x - a.x, dy = c.y - a.y, l = hyp(dx, dy) || 1e-6;
    const nx = -dy / l, ny = dx / l;
    const e = (b.x - a.x) * nx + (b.y - a.y) * ny - t.rest;
    const u = 1 - s;
    const k = cap(t, (e * t.stiff) / (b.w + u * u * a.w + s * s * c.w), (t.yield * 100 * PULL) / t.size);
    t.sum += k * t.size;              // ... and here, the bending moment
    b.x -= nx * k * b.w; b.y -= ny * k * b.w;
    a.x += nx * k * u * a.w; a.y += ny * k * u * a.w;
    c.x += nx * k * s * c.w; c.y += ny * k * s * c.w;
  }

  // Whatever the capped tubes could not resist becomes their new shape. (Return
  // mapping. Nudging the rest shape by hand from last frame's load overshoots,
  // because steel at yield is only 0.01 units away from steel at rest.)
  #flow() {
    for (const l of this.links) {
      if (!l.flows || l.dead) continue;
      l.flows = false;
      const d = hyp(l.b.x - l.a.x, l.b.y - l.a.y);
      l.bent = (l.bent || 0) + Math.abs(d - l.rest) / l.rest;
      l.rest = Math.max(4, d);
    }
    for (const t of this.bends) {
      if (!t.flows || t.dead) continue;
      t.flows = false;
      const { a, b, c } = t;
      const dx = c.x - a.x, dy = c.y - a.y, d = hyp(dx, dy) || 1e-6;
      const now = ((b.x - a.x) * -dy + (b.y - a.y) * dx) / d;
      t.bent += Math.abs(now - t.rest) / t.size;
      t.rest = now;
      t.s = Math.max(0, Math.min(1, ((b.x - a.x) * dx + (b.y - a.y) * dy) / (d * d)));
    }
  }

  // Internal friction of the metal. Only removes motion that deforms the frame, so
  // the bike still rolls and tumbles freely, but it can't ring like a tuning fork.
  #damp() {
    for (const l of this.links) {
      if (l.dead) continue;
      const { a, b } = l;
      const dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy) || 1e-6;
      const nx = dx / d, ny = dy / d;
      const k = (((b.vx - a.vx) * nx + (b.vy - a.vy) * ny) * 0.25) / (a.w + b.w);
      a.vx += nx * k * a.w; a.vy += ny * k * a.w;
      b.vx -= nx * k * b.w; b.vy -= ny * k * b.w;
    }
    for (const t of this.bends) {
      if (t.dead) continue;
      const { a, b, c, s } = t, u = 1 - s;
      const dx = c.x - a.x, dy = c.y - a.y, d = hyp(dx, dy) || 1e-6;
      const nx = -dy / d, ny = dx / d;
      const rate = (b.vx - u * a.vx - s * c.vx) * nx + (b.vy - u * a.vy - s * c.vy) * ny;
      const k = (rate * 0.35) / (b.w + u * u * a.w + s * s * c.w);
      b.vx -= nx * k * b.w; b.vy -= ny * k * b.w;
      a.vx += nx * k * u * a.w; a.vy += ny * k * u * a.w;
      c.vx += nx * k * s * c.w; c.vy += ny * k * s * c.w;
    }
  }

  step() {
    if (this.over) return;
    const h = DT / SUB;
    this.time += DT;
    for (const l of this.links) l.sum = 0;
    for (const t of this.bends) t.sum = 0;
    for (let s = 0; s < SUB; s++) {
      this.#drive(h);
      for (const n of this.nodes) {
        n.vy += GRAVITY * h;
        n.px = n.x; n.py = n.y;
        n.x += n.vx * h; n.y += n.vy * h;
      }
      for (const l of this.links) l.f = 0;
      for (const t of this.bends) t.f = 0;
      for (let it = 0; it < ITER; it++) {
        for (const l of this.links) this.#solve(l);
        for (const t of this.bends) this.#solveBend(t);
      }
      this.#flow();
      for (const n of this.nodes) this.#collide(n);
      const damp = 1 - 0.02 * h;
      for (const n of this.nodes) {
        n.vx = ((n.x - n.px) / h) * damp; n.vy = ((n.y - n.py) / h) * damp;
        this.#friction(n);
      }
      this.#damp();
      for (const w of this.wheels) w.a += w.om * h;
    }
    this.#damage();
    this.#referee();
  }

  #damage() {
    const h = DT / SUB, toForce = UNIT / (SUB * h * h);
    // steel feels sustained load, not single-substep jitter, so both use a running mean
    for (const l of this.links) {
      if (l.dead) continue;
      l.load += (l.sum * toForce - l.load) * 0.4;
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
    const R = this.report;
    const m = this.metres;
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
        const lean = Math.atan2(this.chest.x - this.hip.x, this.hip.y - this.chest.y);
        if (Math.abs(lean) > 1.75) this.fall('over');
      }
    }
    // the hairpin asks one question: can this thing turn?
    if (this.riding && !this.turned && this.front.x / PPM > HAIRPIN_M) {
      this.turned = true;
      if (!R.steer.ok || R.drive === 'both') { this.offroad = true; this.ground = cliffY; this.say('straight-on'); }
      else if (R.drive === 'front' && !R.direct) { this.chainOff = true; this.say('chain-off'); }
      else this.say('turned');
    }
    if (this.offroad && this.riding && this.hip.x > EDGE_X + 40 && this.hip.y > groundY(EDGE_X) + 60) this.fall('cliff');
    if (this.riding && m >= FINISH_M) { this.won = true; this.say('finish'); }
    if (this.won && m > FINISH_M + 7) this.over = true;

    if (speed < 14) this.still += DT; else this.still = 0;
    if (this.still > (this.fallen ? 0.8 : 1.8)) { if (this.riding && !this.won) this.cause ||= 'stopped'; this.over = true; }
    if (this.fallen && this.time - this.fallen > (this.offroad ? 6 : 4.5)) this.over = true;
    if (this.time > 75) this.over = true;
  }

  get result() {
    return { metres: this.won ? FINISH_M : Math.max(0, Math.min(this.offroad ? HAIRPIN_M + 3 : FINISH_M, this.maxM)), won: !!this.won, cause: this.cause || (this.won ? 'finish' : 'stopped'), snaps: this.snaps, time: this.time, events: this.events };
  }
}

export function simulate(drawing, max = 75) {
  const r = new Ride(drawing);
  while (!r.over && r.time < max) r.step();
  return r;
}
