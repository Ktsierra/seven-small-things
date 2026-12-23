// Turns the drawing book's little language into lines the sheet accepts.
import { tidy, lengthOf, nearest } from '../web/rules.js';
// A natural cubic spline: the roundest line through all the points, like a bent strip of wood.
export const smooth = pts => {
  const n = pts.length - 1; if (n < 2) return pts;
  const h = Array.from({ length: n }, (_, i) => Math.max(1, Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) ** 0.8));
  const second = [0, 1].map(q => { // how strongly it bends at every point, from one tridiagonal system
    const c = [0], d = [0], m = new Array(n + 1).fill(0);
    for (let i = 1; i < n; i++) { const r = 6 * ((pts[i + 1][q] - pts[i][q]) / h[i] - (pts[i][q] - pts[i - 1][q]) / h[i - 1]), w = 2 * (h[i - 1] + h[i]) - h[i - 1] * c[i - 1]; c[i] = h[i] / w; d[i] = (r - h[i - 1] * d[i - 1]) / w; }
    for (let i = n - 1; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1]; return m;
  });
  const out = [pts[0]];
  for (let i = 0; i < n; i++) for (let k = 1, N = Math.max(3, Math.round(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) / 3)); k <= N; k++) {
    const b = k / N, a = 1 - b; out.push([0, 1].map(q => a * pts[i][q] + b * pts[i + 1][q] + ((a ** 3 - a) * second[q][i] + (b ** 3 - b) * second[q][i + 1]) * h[i] * h[i] / 6));
  }
  return out;
};
export function points(d) {
  const out = [];
  for (const [, how, rest] of d.matchAll(/([~/@]?)([^~/@]+)/g)) {
    const n = rest.trim().split(/[\s,]+/).map(Number); if (n.some(Number.isNaN)) throw new Error('not a number in: ' + d);
    if (how === '@') { const [cx, cy, rx, ry, a, b, rx2 = rx, ry2 = ry] = n, m = Math.max(12, Math.ceil(Math.abs(b - a) / 10)); for (let i = 0; i <= m; i++) { const t = i / m, w = (a + (b - a) * t) * Math.PI / 180; out.push([cx + (rx + (rx2 - rx) * t) * Math.cos(w), cy + (ry + (ry2 - ry) * t) * Math.sin(w)]); } continue; }
    const p = []; for (let i = 0; i < n.length; i += 2) p.push([n[i], n[i + 1]]);
    out.push(...(how === '~' ? smooth([out.at(-1), ...p]).slice(1) : p));
  }
  return out;
}
/** Points in millimetres become a line in units: x, y and steps. */
export function toLine(pts, scale = 4) {
  let x = Math.round(pts[0][0] * scale), y = Math.round(pts[0][1] * scale); const line = { x, y, p: [] };
  for (const [a, b] of pts.slice(1)) { const nx = Math.round(a * scale), ny = Math.round(b * scale); if (nx !== x || ny !== y) line.p.push(nx - x, ny - y); x = nx; y = ny; }
  line.p = tidy(line.p); return line;
}
/** A picture as lines: itself, then what grows out of it, each starting exactly on the picture. */
export function picture({ d, kids = [] }) {
  const main = points(d), whole = toLine(main), lines = [{ pts: main, from: -1 }];
  for (const k of kids) {
    const pts = points(k); let best = { d: Infinity };
    lines.forEach((l, i) => { const n = nearest(toLine(l.pts), pts[0][0] * 4, pts[0][1] * 4); if (n.d < best.d - 0.5) best = { ...n, i }; });
    if (best.d > 100) console.warn('starts', Math.round(best.d / 4), 'mm away from its picture:', k.slice(0, 40));
    pts[0] = [best.x / 4, best.y / 4]; lines.push({ pts, from: best.i });
  }
  return { lines, length: lengthOf(whole.p) / 4 };
}
