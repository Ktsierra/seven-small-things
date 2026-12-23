// Turns a messy freehand drawing into a structure physics can work with.
//
// Drawing units: the sheet is 640 x 400. Wheels are printed on the sheet at fixed
// hubs (as in Lawson's 2006 study), everything else is drawn by the player.
//
// A drawing looks like this:
//   { frame: [[{x,y},...], ...], chain: [[{x,y},...], ...],
//     saddle: {x,y}|null, bars: {x,y}|null, pedals: {x,y}|null }

import { hyp } from './exact.js';
export const SHEET = { w: 640, h: 400 };
export const WHEEL_R = 82;
export const REAR = { x: 172, y: 262 };
export const FRONT = { x: 468, y: 262 };
export const SPACING = 26;      // distance between nodes along a tube
const SNAP = 30;                // how close is "attached" to a hub, saddle, pedal...
const CLOSE = 30;               // a loose end this near another tube was meant to touch it
const AXLE = 26;                // pedals this near a hub sit on its axle, like in 1863
const WELD = 17;                // how close two tubes must pass to be welded together

const dist = (a, b) => hyp(a.x - b.x, a.y - b.y);

// ---------------------------------------------------------------- strokes

export function simplify(pts, eps = 5) {
  if (pts.length < 3) return pts.slice();
  let worst = 0, at = 0;
  const a = pts[0], b = pts[pts.length - 1];
  const len = dist(a, b);
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const d = len < 1e-6 ? dist(p, a)
      : Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / len;
    if (d > worst) { worst = d; at = i; }
  }
  if (worst <= eps) return [a, b];
  return simplify(pts.slice(0, at + 1), eps).slice(0, -1).concat(simplify(pts.slice(at), eps));
}

export function strokeLength(pts) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

function pointToSegment(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  const q = { x: a.x + t * dx, y: a.y + t * dy };
  return { d: dist(p, q), t, q };
}

export function distanceToStroke(p, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) best = Math.min(best, pointToSegment(p, pts[i - 1], pts[i]).d);
  return pts.length === 1 ? dist(p, pts[0]) : best;
}

function crossing(a, b, c, d) {
  const r = { x: b.x - a.x, y: b.y - a.y }, s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + t * r.x, y: a.y + t * r.y };
}

function insidePolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

// ---------------------------------------------------------------- frame -> nodes

/** Pedals dropped on a hub turn that wheel directly. Which one, if any? */
export const axleOf = d => (!d.pedals ? null : dist(d.pedals, FRONT) < AXLE ? 'front' : dist(d.pedals, REAR) < AXLE ? 'rear' : null);

// Anchors are the places a tube wants to end: both hubs, saddle, bars, pedals. Pedals on an
// axle don't get an anchor of their own. They'd compete with the hub for the end of the fork,
// and whoever lost would be left with a loose wheel.
function anchorsOf(d) {
  const a = [{ ...REAR, kind: 'rear' }, { ...FRONT, kind: 'front' }];
  for (const kind of ['saddle', 'bars', 'pedals']) if (d[kind] && !(kind === 'pedals' && axleOf(d))) a.push({ ...d[kind], kind });
  return a;
}

export function buildFrame(drawing) {
  const anchors = anchorsOf(drawing);
  const joints = anchors.map(a => ({ x: a.x, y: a.y, kind: a.kind }));
  const jointAt = (p, r) => {
    let best = null, bd = r;
    for (const j of joints) { const d = dist(p, j); if (d < bd) { bd = d; best = j; } }
    return best;
  };
  const addJoint = p => { const j = { x: p.x, y: p.y, kind: null }; joints.push(j); return j; };

  // 1. straighten strokes into segments
  let segs = [];
  for (const raw of drawing.frame) {
    if (strokeLength(raw) < 14) continue;
    const s = simplify(raw, 6);
    for (let i = 1; i < s.length; i++) segs.push([{ ...s[i - 1] }, { ...s[i] }]);
  }

  // 2. where must each segment be cut? at anchors, crossings, and near other tube ends
  const cuts = segs.map(([a, b]) => [{ t: 0, p: a }, { t: 1, p: b }]);
  const cutAt = (i, p) => {
    const [a, b] = segs[i];
    const h = pointToSegment(p, a, b);
    cuts[i].push({ t: h.t, p });
  };
  segs.forEach(([a, b], i) => {
    for (const an of anchors) {
      const h = pointToSegment(an, a, b);
      if (h.d < (an.kind === 'rear' || an.kind === 'front' ? SNAP * 0.8 : SNAP) && h.t > 0.02 && h.t < 0.98) cutAt(i, an);
    }
    segs.forEach(([c, d], k) => {
      if (k === i) return;
      if (k > i) {
        const x = crossing(a, b, c, d);
        if (x) { cutAt(i, x); cutAt(k, x); }
      }
      for (const end of [c, d]) {
        const h = pointToSegment(end, a, b);
        if (h.d < WELD && h.t > 0.02 && h.t < 0.98) cutAt(i, end);
      }
    });
  });

  // 3. turn cut points into shared joints, anchors first
  const edges = [];
  const seen = new Set();
  segs.forEach((_, i) => {
    const list = cuts[i].sort((p, q) => p.t - q.t);
    const js = [];
    for (const c of list) {
      const j = jointAt(c.p, SNAP) && jointAt(c.p, SNAP).kind ? jointAt(c.p, SNAP) : jointAt(c.p, WELD) || addJoint(c.p);
      if (js[js.length - 1] !== j) js.push(j);
    }
    for (let k = 1; k < js.length; k++) {
      const a = joints.indexOf(js[k - 1]), b = joints.indexOf(js[k]);
      const key = Math.min(a, b) + ':' + Math.max(a, b);
      if (a === b || seen.has(key)) continue;
      seen.add(key);
      edges.push([a, b]);
    }
  });

  // 4. saddles come with a post, bars with a stem, cranks with a shell: if a part was
  //    dropped near a tube but not on one, reach over and attach it
  for (const [kind, reach] of [['saddle', 74], ['bars', 74], ['pedals', 52]]) {
    const i = joints.findIndex(j => j.kind === kind);
    if (i < 0 || edges.some(e => e.includes(i))) continue;
    const p = joints[i];
    let best = null;
    edges.forEach(([a, b], k) => {
      const h = pointToSegment(p, joints[a], joints[b]);
      if (h.d < reach && (!best || h.d < best.d)) best = { ...h, k, a, b };
    });
    if (!best) continue;
    const near = [best.a, best.b].find(n => dist(joints[n], best.q) < WELD && joints[n].kind !== 'front' && joints[n].kind !== 'rear');
    let target = near;
    if (target === undefined) {
      joints.push({ x: best.q.x, y: best.q.y, kind: null });
      target = joints.length - 1;
      edges.splice(best.k, 1, [best.a, target], [target, best.b]);
    }
    edges.push([i, target]);
  }

  // 5. a tube that stops just short of another one was meant to touch it
  for (let i = 0; i < joints.length; i++) {
    const mine = edges.filter(e => e.includes(i));
    if (joints[i].kind || mine.length !== 1) continue;
    let best = null;
    edges.forEach((e, k) => {
      if (e.includes(i) || e.some(n => mine[0].includes(n))) return;
      const h = pointToSegment(joints[i], joints[e[0]], joints[e[1]]);
      if (h.d < CLOSE && (!best || h.d < best.d)) best = { ...h, e, k };
    });
    if (!best) continue;
    const end = best.e.find(n => dist(joints[n], best.q) < WELD);
    if (end !== undefined) { edges.push([i, end]); continue; }
    joints[i].x = best.q.x; joints[i].y = best.q.y;
    edges.splice(best.k, 1, [best.e[0], i], [i, best.e[1]]);
  }
  return { joints, edges };
}

// ---------------------------------------------------------------- understanding it

function component(frame, start, skipEdge) {
  const seen = new Set([start]);
  const todo = [start];
  while (todo.length) {
    const n = todo.pop();
    frame.edges.forEach((e, i) => {
      if (skipEdge && skipEdge(e, i)) return;
      const m = e[0] === n ? e[1] : e[1] === n ? e[0] : -1;
      if (m >= 0 && !seen.has(m)) { seen.add(m); todo.push(m); }
    });
  }
  return seen;
}

// The front wheel steers if it hangs from ONE column that the handlebars turn:
// starting at the hub and climbing, nothing may tie the hub to the rest of the
// frame except things that attach to that column higher up.
export function steering(frame) {
  const front = frame.joints.findIndex(j => j.kind === 'front');
  const rear = frame.joints.findIndex(j => j.kind === 'rear');
  const bars = frame.joints.findIndex(j => j.kind === 'bars');
  const J = frame.joints;
  const nb = n => frame.edges.filter(e => e.includes(n)).map(e => (e[0] === n ? e[1] : e[0]));
  const hub = nb(front);
  if (!hub.length) return { ok: false, why: 'no-fork' };
  if (bars < 0) return { ok: false, why: 'no-bars' };
  if (!component(frame, front).has(bars)) return { ok: false, why: 'bars-loose' };

  // climb from the hub, always continuing as straight as possible
  const column = [front];
  let dir = null, at = front;
  for (let guard = 0; guard < 40; guard++) {
    const opts = nb(at).filter(n => !column.includes(n)).map(n => {
      const v = { x: J[n].x - J[at].x, y: J[n].y - J[at].y };
      const l = hyp(v.x, v.y) || 1;
      v.x /= l; v.y /= l;
      const straight = dir ? v.x * dir.x + v.y * dir.y : -v.y + (n === bars ? 0.2 : 0);
      return { n, v, straight };
    }).sort((p, q) => q.straight - p.straight);
    const best = opts[0];
    if (!best || best.straight < (dir ? 0.55 : 0.35)) break;
    column.push(best.n);
    dir = dir ? { x: dir.x * 0.6 + best.v.x * 0.4, y: dir.y * 0.6 + best.v.y * 0.4 } : best.v;
    at = best.n;
    if (at === bars || J[at].kind === 'rear') break;
  }
  const onColumn = n => column.includes(n);
  if (J[column[column.length - 1]].kind === 'rear' || column.length < 2) return { ok: false, why: 'welded', column };
  const extra = hub.filter(n => !onColumn(n));
  const rest = component(frame, rear, e => onColumn(e[0]) && onColumn(e[1]));
  if (extra.some(n => rest.has(n) || component(frame, n, e => e.includes(front)).has(rear))) return { ok: false, why: 'welded', column };

  // bars must sit on the column, or on a stem that is attached only to it
  if (!onColumn(bars)) {
    const stem = component(frame, bars, e => onColumn(e[0]) || onColumn(e[1]));
    if (stem.has(rear)) return { ok: false, why: 'bars-on-frame', column };
    const touches = frame.edges.some(e => (stem.has(e[0]) && onColumn(e[1])) || (stem.has(e[1]) && onColumn(e[0])));
    if (!touches) return { ok: false, why: 'bars-loose', column };
  }
  return { ok: true, why: null, column };
}

const HUB_GRIP = 34;
export function chainEngages(drawing) {
  const hits = new Set();
  const targets = { rear: REAR, front: FRONT };
  if (drawing.pedals) targets.pedals = drawing.pedals;
  for (const stroke of drawing.chain) {
    if (strokeLength(stroke) < 20) continue;
    const closed = dist(stroke[0], stroke[stroke.length - 1]) < 60;
    for (const [k, p] of Object.entries(targets)) {
      if (distanceToStroke(p, stroke) < HUB_GRIP || (closed && insidePolygon(p, stroke))) hits.add(k);
    }
  }
  return hits;
}

export function analyse(drawing) {
  const frame = buildFrame(drawing);
  const idx = k => frame.joints.findIndex(j => j.kind === k);
  const main = component(frame, idx('rear'));
  const has = k => idx(k) >= 0 && main.has(idx(k)) && frame.edges.some(e => e.includes(idx(k)));
  const chain = chainEngages(drawing);
  const direct = axleOf(drawing);

  let drive = 'none';
  if (drawing.pedals) {
    if (direct) drive = direct;
    else if (chain.has('pedals') && chain.has('rear') && chain.has('front')) drive = 'both';
    else if (chain.has('pedals') && chain.has('rear')) drive = 'rear';
    else if (chain.has('pedals') && chain.has('front')) drive = 'front';
  }
  const steer = steering(frame);
  return {
    frame,
    wheelsJoined: main.has(idx('front')),
    saddle: has('saddle'),
    bars: has('bars'),
    pedals: !!direct || has('pedals'),
    chain: [...chain].sort(),
    direct,
    drive,
    steer,
    tubes: frame.edges.length,
  };
}
