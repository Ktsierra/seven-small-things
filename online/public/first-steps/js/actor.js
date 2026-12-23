// Puts the drawing on the skeleton: the picture is cut along the lattice and every piece
// follows its own four corners.
import { SHEET } from './body.js';
import { CRAYONS, wax, hatch, rub, sheet, mix } from './crayon.js';

export const K = 2;       // the picture is drawn at twice the size of the sheet
const PAD = 70;

export function colourIn(strokes, scanned) {
  const c = sheet((SHEET.w + PAD * 2) * K, (SHEET.h + PAD * 2) * K), g = c.getContext('2d'); g.setTransform(K, 0, 0, K, PAD * K, PAD * K);
  const { ink, solid, stroke } = scanned, FW = SHEET.w / 4;
  for (const col of new Set(ink)) { // the insides, scribbled
    if (col < 0) continue; const area = new Path2D(); let any = false, x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0;
    for (let i = 0; i < ink.length; i++) if (ink[i] === col && solid[i] && !stroke[i]) { const x = (i % FW) * 4, y = Math.floor(i / FW) * 4; area.rect(x - 3, y - 3, 10, 10); any = true; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (!any) continue; const light = mix(CRAYONS[col], '#ffffff', 0.3); g.save(); g.clip(area); g.globalAlpha = 0.5; g.fillStyle = light; g.fillRect(x0 - 5, y0 - 5, x1 - x0 + 14, y1 - y0 + 14); hatch(g, x0 - 5, y0 - 5, x1 + 9, y1 + 9, light, { gap: 7, width: 6.5, tilt: 0.45, seed: col + 5 }); hatch(g, x0 - 5, y0 - 5, x1 + 9, y1 + 9, CRAYONS[col], { gap: 15, width: 3, tilt: 0.55, seed: col + 9, alpha: 0.5 }); g.restore();
  }
  strokes.forEach((s, i) => wax(g, s.p, CRAYONS[s.c], s.w, i + 2)); rub(g);
  return c;
}

export class Actor {
  constructor(body, picture, eyes) {
    this.b = body; this.pic = picture;
    this.eyes = eyes.map(e => { const gx = (e.x - body.ox) / body.size, gy = (e.y - body.oy) / body.size; let near = 0, d = Infinity; body.cells.forEach((c, i) => { const q = (c.gx + 0.5 - gx) ** 2 + (c.gy + 0.5 - gy) ** 2; if (q < d) { d = q; near = i; } }); const c = body.cells[near]; return { cell: near, s: gx - c.gx, t: gy - c.gy, r: e.r, px: 0, py: 0, vx: 0, vy: 0 }; });
  }
  corner(c, cell, s, t) { const [p, q, r, u] = this.b.cells[cell].n, { x, y } = c, a = (1 - s) * (1 - t), b = s * (1 - t), d = s * t, e = (1 - s) * t; return [x[p] * a + x[q] * b + x[r] * d + x[u] * e, y[p] * a + y[q] * b + y[r] * d + y[u] * e]; }
  /** toX, toY turn world units into pixels */
  draw(g, c, toX, toY, alpha = 1, dt = 0.016) {
    const { b, pic } = this, S = b.size, u = K; g.save(); g.globalAlpha = alpha;
    const piece = (gx, gy, P) => {
      const sx = (b.ox + gx * S + PAD) * u, sy = (b.oy + gy * S + PAD) * u, w = S * u;
      const tri = (A, B, C, x0, y0, x1, y1, x2, y2) => { // affine map from picture corners to screen corners
        const mx = (A[0] + B[0] + C[0]) / 3, my = (A[1] + B[1] + C[1]) / 3, grow = q => { const dx = q[0] - mx, dy = q[1] - my, l = Math.hypot(dx, dy) || 1; return [q[0] + (dx / l) * 0.9, q[1] + (dy / l) * 0.9]; };
        const den = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0), a = ((B[0] - A[0]) * (y2 - y0) - (C[0] - A[0]) * (y1 - y0)) / den, cc = ((C[0] - A[0]) * (x1 - x0) - (B[0] - A[0]) * (x2 - x0)) / den, bb = ((B[1] - A[1]) * (y2 - y0) - (C[1] - A[1]) * (y1 - y0)) / den, d = ((C[1] - A[1]) * (x1 - x0) - (B[1] - A[1]) * (x2 - x0)) / den;
        g.save(); g.beginPath(); g.moveTo(...grow(A)); g.lineTo(...grow(B)); g.lineTo(...grow(C)); g.clip(); g.transform(a, bb, cc, d, A[0] - a * x0 - cc * y0, A[1] - bb * x0 - d * y0); const X = Math.max(0, x0 < x1 ? x0 : x1) - 2, Y = Math.max(0, Math.min(y0, y2)) - 2; g.drawImage(pic, sx - 2, sy - 2, w + 4, w + 4, sx - 2, sy - 2, w + 4, w + 4); void X; void Y; g.restore();
      };
      tri(P[0], P[1], P[3], sx, sy, sx + w, sy, sx, sy + w); tri(P[2], P[3], P[1], sx + w, sy + w, sx, sy + w, sx + w, sy);
    };
    const px = q => [toX(q[0]), toY(q[1])];
    for (const s of b.spare) { const n = b.cells[s.near], dx = s.gx - n.gx, dy = s.gy - n.gy; piece(s.gx, s.gy, [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => px(this.corner(c, s.near, dx + i, dy + j)))); }
    for (const n of b.cells) piece(n.gx, n.gy, n.n.map(k => [toX(c.x[k]), toY(c.y[k])]));
    // googly eyes: the pupils are loose
    const z = Math.abs(toX(1) - toX(0));
    for (const e of this.eyes) {
      const [wx, wy] = this.corner(c, e.cell, e.s, e.t), vx = e.lx === undefined ? 0 : (wx - e.lx) / Math.max(dt, 0.004), vy = e.ly === undefined ? 0 : (wy - e.ly) / Math.max(dt, 0.004); e.lx = wx; e.ly = wy;
      if (alpha === 1) { const ax = (vx - (e.ovx ?? vx)) * 0.5, ay = (vy - (e.ovy ?? vy)) * 0.5; e.ovx = vx; e.ovy = vy; e.vx = (e.vx - ax) * 0.9 + (0.25 - e.px) * 1.6; e.vy = (e.vy - ay) * 0.9 - 0.5; e.px += e.vx * dt; e.py += e.vy * dt; const l = Math.hypot(e.px, e.py); if (l > 0.46) { e.px *= 0.46 / l; e.py *= 0.46 / l; e.vx *= -0.3; e.vy *= -0.3; } }
      const X = toX(wx), Y = toY(wy), r = e.r * z; g.fillStyle = '#fffefb'; g.strokeStyle = '#2b2a33'; g.lineWidth = Math.max(1.5, 2.6 * z); g.beginPath(); g.arc(X, Y, r, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#2b2a33'; g.beginPath(); g.arc(X + e.px * r, Y - e.py * r, r * 0.5, 0, 7); g.fill();
    }
    g.restore();
  }
}
