// Puts the pieces together: body, sleeves, collar, hanger. Knits row by row from the hem up.
import { COLS, ROWS, SLEEVE, NECK, SLOPE, inside } from './chart.js';
import { Wool } from './wool.js';

const LEAN = 0.15, TUCK = 13.4;                        // how far the sleeves swing out
export const SHAPE = { w: COLS * 1.86, h: ROWS * 0.86 + 24 };      // the whole thing, in stitch widths
const H = 0.84;                           // a stitch is a little wider than it is tall
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const bump = (x, y, cx, cy, rx, ry, a) => { const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2; return d < 9 ? a * Math.exp(-d) : 0; };

export class Sweater {
  constructor(pattern, yarn, unit, ratio = 1) {
    this.p = pattern; this.yarn = yarn; this.u = unit * ratio; this.wool = new Wool(yarn, this.u, this.u * H); const u = this.u;
    this.W = Math.ceil(SHAPE.w * u); this.Hh = Math.ceil(SHAPE.h * u); this.cx = this.W / 2; this.top = 22 * u; this.hem = this.top + ROWS * u * H;
    const layer = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
    this.body = layer((COLS + 4) * u, (ROWS + 3) * u * H); this.arm = layer((SLEEVE.cols + 4) * u, (SLEEVE.rows + 3) * u * H); this.row = 0; this.armRow = 0;
  }
  get rows() { return ROWS; }
  /** where stitch x of row y sits. Ribbing pulls the fabric in. */
  squeeze(y) { return y < 12 ? 0.93 + 0.05 * (y / 12) ** 2 : Math.min(1, 0.98 + (y - 12) * 0.002); }
  /** half the width of the sleeve at row y */
  half(y) { return y < 11 ? 12 + (y / 11) ** 2 * 1.4 : 13.4 + Math.min(1, (y - 11) / 86) * 6.4; }
  /** the middle of stitch x, row r of the body, in canvas pixels */
  spot(x, r) { return [this.cx + (x + 0.5 - COLS / 2) * this.u * this.squeeze(r), this.hem - (r + 0.5) * this.u * H]; }
  bodyLight(x, y) {
    const k = (x - COLS / 2) / (COLS / 2); let l = 0.72 - 0.2 * Math.abs(k) ** 5 - 0.05 * k;
    // folds: down from the shoulders, in from the armpits, and a few lazy ones at the bottom
    for (const s of [-1, 1]) { const cx = COLS / 2 + s * 34; l += bump(x + (y - 100) * 0.16 * s, y, cx, 104, 3.6, 34, -0.15) + bump(x + (y - 100) * 0.16 * s, y, cx - s * 6, 104, 4, 32, 0.09); l += bump(x, y + (x - COLS / 2) * 0.5 * s, COLS / 2 + s * 49, 116, 14, 3, -0.12); }
    l += bump(x - y * 0.04, y, 30, 26, 4.5, 30, -0.1) + bump(x - y * 0.04, y, 37, 26, 4, 28, 0.06) + bump(x + y * 0.06, y, 76, 20, 4, 26, -0.1) + bump(x + y * 0.06, y, 69, 20, 4, 24, 0.06) + bump(x, y, 54, 12, 40, 3, -0.07);
    return l;
  }
  knitRow(g, piece, y, half, light, wide) {
    const { u, wool } = this, py = g.canvas.height - (y + 1.6) * u * H, rib = piece.rib[y], mid = piece.cols / 2, q = wide(y);
    for (let x = 0; x < piece.cols; x++) { if (!half(x, y)) continue; const n = hash(x, y), col = rib && x % 3 === 2; wool.put(g, piece.get(x, y), g.canvas.width / 2 + (x + 0.5 - mid) * u * q + ((n & 15) - 7.5) * u * 0.005, py, light(x, y) + ((n >>> 4 & 15) - 7.5) * 0.006 - (col ? 0.3 : 0) + (rib && x % 3 === 0 ? 0.05 : 0), n >>> 9); }
  }
  /** Knits up to row n of the body, and the sleeves in step. Returns true when there's nothing left to do. */
  knit(n) {
    const g = this.body.getContext('2d'), a = this.arm.getContext('2d'), arm = this.p.right, end = Math.min(ROWS, Math.floor(n)), armEnd = Math.min(SLEEVE.rows, Math.floor((n / ROWS) * SLEEVE.rows));
    for (; this.row < end; this.row++) this.knitRow(g, this.p.body, this.row, inside, (x, y) => this.bodyLight(x, y), y => this.squeeze(y));
    const half = this.half;
    for (; this.armRow < armEnd; this.armRow++) this.knitRow(a, arm, this.armRow, (x, y) => { const m = x + 0.5 - SLEEVE.cols / 2, t = half(y); if (Math.abs(m) > t) return false; const out = (m + t) / (2 * t); return y < SLEEVE.rows - 8 * out - 24 * out ** 4; },
      (x, y) => { const k = (x + 0.5 - SLEEVE.cols / 2) / half(y); return 0.68 - 0.24 * Math.abs(k) ** 4 + 0.05 * k + bump(x + y * 0.1, y, 22, 60, 2.6, 26, -0.12) + bump(x + y * 0.1, y, 27, 60, 2.6, 24, 0.07) + bump(x, y - x * 0.35, 14, 40, 14, 3, -0.09) + bump(x, y - x * 0.35, 14, 45, 14, 3, 0.05) - (y > 88 ? (1 - (k + 1) / 2) * (y - 88) * 0.012 : 0); }, () => 1);
    return this.row >= ROWS;
  }
  neck(t, deep) { return [this.cx + Math.cos(t) * NECK.half * this.u, this.top + Math.sin(t) * deep * this.u * H]; }

  draw(g) {
    const { u, cx, top, W, Hh } = this; g.clearRect(0, 0, W, Hh); const done = this.row >= ROWS, grown = this.row / ROWS;
    // the hanger
    g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#b9bcc4'; g.lineWidth = u * 0.95; g.beginPath(); g.moveTo(cx, top + 3 * u); g.lineTo(cx, top - 6.5 * u); g.arc(cx + 0.4 * u, top - 11.5 * u, 4.6 * u, Math.PI * 0.62, Math.PI * 1.98); g.stroke(); g.strokeStyle = '#ffffff90'; g.lineWidth = u * 0.3; g.stroke();
    const wood = y => { g.beginPath(); g.moveTo(cx - 48 * u, top + 14 * u + y); g.quadraticCurveTo(cx - 20 * u, top + 3 * u + y, cx, top + 1.5 * u + y); g.quadraticCurveTo(cx + 20 * u, top + 3 * u + y, cx + 48 * u, top + 14 * u + y); g.stroke(); }; g.strokeStyle = '#8a5527'; g.lineWidth = 4 * u; wood(0.5 * u); g.strokeStyle = '#c98a48'; g.lineWidth = 3 * u; wood(0); g.strokeStyle = '#e6b173'; g.lineWidth = 0.7 * u; wood(-0.8 * u);
    // inside the back of the neck
    if (done) { g.save(); g.beginPath(); g.ellipse(cx, top, NECK.half * u, NECK.deep * u * H, 0, 0, Math.PI); g.ellipse(cx, top, NECK.half * u, NECK.back * u * H, 0, Math.PI, 0, true); g.closePath(); g.fillStyle = this.yarn.c[4]; g.fill(); g.clip(); g.fillStyle = '#0000003a'; g.fillRect(0, 0, W, Hh); g.restore(); this.collar(g, NECK.back, 4, 0.38, false); this.tag(g); }
    for (const s of [-1, 1]) { g.save(); g.translate(cx + s * (COLS / 2 - 1.5) * u, top + (SLOPE - 1.2) * u * H); g.scale(s, 1); g.rotate(-LEAN); g.drawImage(this.arm, -(this.arm.width / 2) + TUCK * u, -(3 - 1.6) * u * H); g.restore(); }
    // the body throws a shadow on the sleeves
    g.save(); g.shadowColor = '#00000085'; g.shadowBlur = 5 * u; g.shadowOffsetY = 1.5 * u; g.drawImage(this.body, cx - this.body.width / 2, this.hem - this.body.height + 1.1 * u * H); g.restore();
    if (done) this.collar(g, NECK.deep, 6, 0.74, true); else this.needles(g, this.hem - (this.row + 0.4) * u * H, grown);
  }
  collar(g, deep, rows, light, front) {
    const { u } = this, n = Math.round(front ? 62 : 46);
    for (let j = 0; j < rows; j++) for (let i = 0; i <= n; i++) { const t = Math.PI * (i / n), k = j / rows, [x, y] = this.neck(t, deep), dx = -Math.cos(t), dy = -Math.sin(t) * (front ? 1 : 0.8), a = Math.atan2(dx, -dy) * 0.9, off = j * u * H * (front ? 0.98 : 0.8) - u * 0.4; g.save(); g.translate(x + dx * off * 0.8, y + dy * off); g.rotate(a); this.wool.put(g, j === rows - 2 ? 1 : 0, 0, 0, light - (i % 3 === 2 ? 0.3 : 0) - (front ? 0.12 * Math.abs(Math.cos(t)) ** 3 : 0) + k * 0.03, i * 7 + j); g.restore(); }
  }
  tag(g) { const { u, cx, top } = this, w = 14 * u, h = 5.8 * u, y = top + 6.4 * u; g.fillStyle = '#f8f4ea'; g.fillRect(cx - w / 2, y, w, h); g.fillStyle = '#0000000d'; for (let i = 0; i < h; i += u * 0.4) g.fillRect(cx - w / 2, y + i, w, u * 0.2); g.fillStyle = '#23211f'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `400 ${2.5 * u}px "Bagel Fat One", sans-serif`; g.fillText('Ugly', cx, y + h * 0.33); g.fillText('Commits', cx, y + h * 0.76, w * 0.92); }
  needles(g, y, k) { const { u, cx } = this, r = (COLS / 2 + 6) * u, wob = Math.sin(this.row * 1.9) * 2.5 * u; for (const s of [-1, 1]) { g.save(); g.translate(cx, y); g.rotate(s * (0.05 + 0.02 * Math.sin(this.row))); g.strokeStyle = '#7d4a1f'; g.lineWidth = 2.6 * u; g.beginPath(); g.moveTo(-s * r * 0.75, wob * s); g.lineTo(s * r * 1.12, wob * s); g.stroke(); g.strokeStyle = '#deaa6b'; g.lineWidth = 1.7 * u; g.stroke(); g.fillStyle = this.yarn.c[2]; g.beginPath(); g.arc(s * r * 1.12, wob * s, 2.4 * u, 0, 7); g.fill(); g.restore(); } void k; }

  /** What's under this point? In canvas pixels. */
  at(px, py) {
    const { u, cx, top } = this, r = Math.floor((this.hem - py) / (u * H)), q = this.squeeze(Math.max(0, r)), x = Math.floor((px - cx) / (u * q) + COLS / 2);
    if (r >= 0 && r < this.row && x >= 0 && x < COLS && inside(x, r)) return this.p.body.notes[r * COLS + x];
    const s = px < cx ? -1 : 1, dx = (px - cx - s * (COLS / 2 - 1.5) * u) * s, dy = py - top - (SLOPE - 1.2) * u * H, lx = dx * Math.cos(LEAN) - dy * Math.sin(LEAN) - TUCK * u, ly = dx * Math.sin(LEAN) + dy * Math.cos(LEAN); if (ly > 0 && ly < SLEEVE.rows * u * H && Math.abs(lx) < (this.half(SLEEVE.rows - ly / (u * H)) + 0.6) * u) return this.p.right.notes[0]; return null;
  }
}
