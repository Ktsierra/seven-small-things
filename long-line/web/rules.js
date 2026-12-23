// The rules of the sheet. The page and the server both run this file: that is why your own line can
// appear at once and still be the line the server keeps.
//
// Everything is a whole number. One unit is a quarter of a millimetre of paper.
export const METRE = 4000, WIDTH = 52;                    // a line is 13 mm thick, wherever you look from
export const TILE = 16384, HALF = 2048;                   // the sheet is stored in squares of about four metres…
export const LIMIT = TILE * HALF - 2 * TILE;              // …and is 16 km across. Endless enough
export const INK = 6400, REFILL = 500, LEAST = 400;       // a full tank, what trickles back each second, what even a dot costs
export const SHORTEST = 60, POINTS = 800;                 // shorter than this is a tap, not a line
export const HASTE = [60, 300];                           // points allowed at once, and more for each second you draw
export const NEAR = 40;                                   // how far from a line its child may start: the thickness, and a little
export const UNDO = 60;                                   // seconds in which you can take your last line back

// How the sheet looks from further and further away: bigger squares, and lines without the detail
// nobody could see. `from` is the smallest zoom (pixels per unit) that still uses the level.
export const LEVELS = [
  { size: TILE, tol: 0, from: 0.04 },
  { size: TILE * 4, tol: 16, from: 0.01 },
  { size: TILE * 16, tol: 64, from: 0 },
];
export const levelFor = zoom => LEVELS.findIndex(l => zoom >= l.from);

// ---------------------------------------------------------------- names for lines
// A line's number says which square it starts in, so it can be found again without an index.
// Zero is the first dot, where everything begins.
const ROOM = 2 ** 20, ROW = HALF * 2;
export const square = v => Math.floor(v / TILE);
export const keyOf = (tx, ty) => (tx + HALF) * ROW + ty + HALF;
export const idOf = (key, n) => key * ROOM + n;
export const keyOfId = id => Math.floor(id / ROOM);
export const placeOf = id => id % ROOM;
export const cornerOf = key => [Math.floor(key / ROW) - HALF, key % ROW - HALF];

// ---------------------------------------------------------------- ink
/** How full a tank is now, if it held `ink` at the time `at`. */
export const filled = (ink, at, now, full = INK, rate = REFILL) => Math.min(full, ink + Math.max(0, now - at) * rate / 1000);

/** A pen on the paper. It takes steps and only makes the ones the rules allow. */
export class Pen {
  constructor(x, y, ink) { this.x = x; this.y = y; this.ink = ink; this.p = []; this.length = 0; }
  get dry() { return this.ink < 1 || this.p.length >= POINTS * 2; }
  to(x, y) { return this.step(Math.round(x) - this.x, Math.round(y) - this.y); }
  /** Returns whether anything was drawn. A step that needs too much ink stops where the ink does. */
  step(dx, dy) {
    if (this.dry || !Number.isInteger(dx) || !Number.isInteger(dy) || !(dx || dy)) return false;
    let d = Math.hypot(dx, dy); if (d > this.ink) { const k = this.ink / d; dx = Math.trunc(dx * k); dy = Math.trunc(dy * k); d = this.ink; }
    if (Math.abs(this.x + dx) > LIMIT || Math.abs(this.y + dy) > LIMIT) return false;
    this.ink -= d; if (!dx && !dy) return false;
    this.x += dx; this.y += dy; this.length += d; this.p.push(dx, dy); return true;
  }
}

// ---------------------------------------------------------------- shapes
// A line is { id, seq, at, from, deep, x, y, p }: its number, the how-manyth it is, when it was finished,
// the line it starts on, how many lines away from the first dot, where it starts, and its steps.
export const lengthOf = p => { let l = 0; for (let i = 0; i < p.length; i += 2) l += Math.hypot(p[i], p[i + 1]); return l; };
export function boxOf({ x, y, p }) {
  let x0 = x, y0 = y, x1 = x, y1 = y;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; y += p[i + 1]; if (x < x0) x0 = x; else if (x > x1) x1 = x; if (y < y0) y0 = y; else if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
}
export const touches = (a, b, m = 0) => a[0] <= b[2] + m && a[2] >= b[0] - m && a[1] <= b[3] + m && a[3] >= b[1] - m;

/** The point of a line that is nearest to x, y: how far, where, on which step, how far along it. */
export function nearest({ x, y, p }, px, py) {
  let best = { d: Math.hypot(px - x, py - y), x, y, i: 0, k: 0 };
  for (let i = 0; i < p.length; i += 2) {
    const dx = p[i], dy = p[i + 1], k = Math.max(0, Math.min(1, ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy || 1)));
    const qx = x + dx * k, qy = y + dy * k, d = Math.hypot(px - qx, py - qy);
    if (d < best.d) best = { d, x: qx, y: qy, i, k };
    x += dx; y += dy;
  }
  return best;
}

/** Leaves out the points that make no visible difference (Ramer, Douglas and Peucker, without recursion). */
export function simplify(p, tol) {
  const n = p.length / 2; if (n < 2 || !tol) return p;
  const X = [0], Y = [0]; for (let i = 0; i < n; i++) { X.push(X[i] + p[i * 2]); Y.push(Y[i] + p[i * 2 + 1]); }
  const keep = new Uint8Array(n + 1); keep[0] = keep[n] = 1;
  for (const todo = [[0, n]]; todo.length;) {
    const [a, b] = todo.pop(), dx = X[b] - X[a], dy = Y[b] - Y[a], l = dx * dx + dy * dy; let far = tol * tol, at = 0;
    for (let i = a + 1; i < b; i++) {
      const k = l ? Math.max(0, Math.min(1, ((X[i] - X[a]) * dx + (Y[i] - Y[a]) * dy) / l)) : 0, ex = X[i] - X[a] - dx * k, ey = Y[i] - Y[a] - dy * k, d = ex * ex + ey * ey;
      if (d > far) { far = d; at = i; }
    }
    if (at) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  const out = []; let last = 0; for (let i = 1; i <= n; i++) if (keep[i]) { const dx = X[i] - X[last], dy = Y[i] - Y[last]; if (dx || dy) out.push(dx, dy); last = i; }
  return out;
}
/** What is kept of a finished line. Under a millimetre of difference, about a third of the points. */
export const tidy = p => simplify(p, 2);

/** A line as it looks from far away, or null if it would be smaller than a pixel. */
export function fromAfar(line, level) {
  const { tol } = LEVELS[level]; if (!tol) return line;
  const [x0, y0, x1, y1] = boxOf(line); if (Math.max(x1 - x0, y1 - y0) < tol * 2) return null;
  return { ...line, p: simplify(line.p, tol) };
}

// ---------------------------------------------------------------- packing
// Small numbers take one byte, bigger ones more. Most steps of a line take two bytes together.
export class Out {
  b = [];
  u(n) { while (n > 127) { this.b.push(n % 128 + 128); n = Math.floor(n / 128); } this.b.push(n); return this; }
  s(n) { return this.u(n < 0 ? -2 * n - 1 : 2 * n); }
  all(list) { for (const n of list) this.s(n); return this; }
  raw(bytes) { for (const v of bytes) this.b.push(v); return this; }
  done() { return Uint8Array.from(this.b); }
}
export class In {
  constructor(bytes) { this.b = bytes; this.i = 0; }
  get left() { return this.b.length - this.i; }
  u() {
    let n = 0, m = 1;
    for (let k = 0; k < 8; k++) { if (this.i >= this.b.length) throw new RangeError('cut short'); const v = this.b[this.i++]; n += (v & 127) * m; if (v < 128) { if (n > Number.MAX_SAFE_INTEGER) break; return n; } m *= 128; }
    throw new RangeError('too big a number');
  }
  s() { const n = this.u(); return n % 2 ? -(n + 1) / 2 : n / 2; }
  steps(n) { if (n * 2 > this.left) throw new RangeError('cut short'); const p = new Array(n * 2); for (let i = 0; i < p.length; i++) p[i] = this.s(); return p; }
}
export function pack(line, out = new Out()) {
  const { id, seq, at, from, deep, x, y, p, gone } = line;
  return out.u(id).u(seq).u(at).s(from ? id - from : 0).u(deep * 2 + (gone ? 1 : 0)).s(x).s(y).u(p.length / 2).all(p);
}
export function unpack(r) {
  const id = r.u(), seq = r.u(), at = r.u(), back = r.s(), d = r.u(), x = r.s(), y = r.s(), p = r.steps(r.u()), line = { id, seq, at, from: back ? id - back : 0, deep: Math.floor(d / 2), x, y, p };
  if (d % 2) line.gone = true; return line;
}

// The first byte of every packed message says what it is.
export const SAY = { LINES: 1, LIVE: 2, DONE: 3, PENS: 4, HOME: 5, STEPS: 6 };

// ---------------------------------------------------------------- the opening drawing
/** web/doodles.json as lines. Everybody numbers them the same way, with or without a server. */
export function opening({ lines }) {
  const next = new Map(), out = [];
  for (const [name, from, x, y, p] of lines) {
    const key = keyOf(square(x), square(y)), n = (next.get(key) || 0) + 1, parent = out[from - 1]; next.set(key, n);
    out.push({ id: idOf(key, n), seq: out.length + 1, at: 0, from: parent ? parent.id : 0, deep: parent ? parent.deep + 1 : 1, x, y, p, name });
  }
  return out;
}
