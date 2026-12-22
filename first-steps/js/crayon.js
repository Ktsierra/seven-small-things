// Wax on paper. A crayon stroke is many thin wobbly lines, rubbed over a grain so the
// paper shows through.
export const CRAYONS = ['#d9382c', '#ef7fa9', '#f4b81c', '#8a5532', '#3f8f4f', '#ee7d22', '#2f74c9', '#6f4bab', '#2b2a33'];
export const mix = (a, b, t) => { const h = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), [p, q] = [h(a), h(b)]; return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
export const rng = seed => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

let grainTile = null;
function grain() {
  if (grainTile) return grainTile; const n = 256, c = sheet(n, n), g = c.getContext('2d'), d = g.createImageData(n, n), r = rng(3), v = new Float32Array(n * n).map(() => r());
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (const [i, j, w] of [[0, 0, 3], [1, 0, 1.5], [0, 1, 1.5], [-1, 0, 1.5], [0, -1, 1.5], [1, 1, 1], [-1, -1, 1]]) s += v[((y + j + n) % n) * n + ((x + i + n) % n)] * w; s /= 11; d.data[(y * n + x) * 4 + 3] = Math.max(0, Math.min(255, (0.485 - s) * 1500)); }
  g.putImageData(d, 0, 0); return (grainTile = c);
}
/** Rub the grain out of whatever is on this canvas. */
export function rub(g, amount = 0.75) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-out'; g.globalAlpha = amount; g.fillStyle = g.createPattern(grain(), 'repeat'); g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.restore(); }

export function wax(g, p, color, width, seed = 1) {
  const r = rng(seed), n = Math.max(3, Math.round(width / 2.4)); g.lineCap = g.lineJoin = 'round';
  if (p.length === 2) p = [...p, p[0] + 0.5, p[1] + 0.5];
  const trace = (ox, oy, j) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) { const x = p[i] + ox + (r() - 0.5) * j, y = p[i + 1] + oy + (r() - 0.5) * j; if (!i) g.moveTo(x, y); else if (i + 2 < p.length) g.quadraticCurveTo(x, y, (p[i] + p[i + 2]) / 2 + ox, (p[i + 1] + p[i + 3]) / 2 + oy); else g.lineTo(x, y); } g.stroke(); };
  g.strokeStyle = color; g.globalAlpha = 0.8; g.lineWidth = width * 0.86; trace(0, 0, 0);
  for (let k = 0; k < n; k++) { const a = r() * 6.283, q = Math.sqrt(r()) * width * 0.46; g.globalAlpha = 0.3; g.strokeStyle = r() < 0.5 ? mix(color, '#000000', 0.12 * r()) : mix(color, '#ffffff', 0.2 * r()); g.lineWidth = 1.6 + r() * 2.6; trace(Math.cos(a) * q, Math.sin(a) * q, 2.2); }
  g.globalAlpha = 1;
}
export function hatch(g, x0, y0, x1, y1, color, { gap = 7, width = 6, tilt = 0.5, seed = 1, alpha = 0.85, tile = false } = {}) {
  const r = rng(seed); g.strokeStyle = color; g.lineCap = g.lineJoin = 'round'; g.globalAlpha = alpha; g.lineWidth = width; const h = y1 - y0; g.beginPath(); let up = false;
  const over = tile ? 0 : Math.abs(h * tilt);       // a tile must join up with copies of itself, so no overlap
  for (let x = x0 - over; x < x1 + over - 0.01; x += gap) { const top = [x + h * tilt + (r() - 0.5) * 5, y0 + (r() - 0.5) * 6], bot = [x + (r() - 0.5) * 5, y1 + (r() - 0.5) * 6]; for (const q of up ? [bot, top] : [top, bot]) g.lineTo(...q); up = !up; }
  g.stroke(); g.globalAlpha = 1;
}
