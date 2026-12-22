// A creature and everything it has learned, in a link. Letters, digits and hyphens only.
import { SHEET } from './body.js';
import { GENES, WORLDS } from './world.js';
const A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', num = (v, n) => { let s = ''; for (; n--;) { s = A[v % 62] + s; v = Math.floor(v / 62); } return s; }, val = s => { let v = 0; for (const c of s) { const i = A.indexOf(c); if (i < 0) throw 0; v = v * 62 + i; } return v; };
const GW = SHEET.w / 4 + 1, STEP = 0.004, HALF = 1900, KEYS = Object.keys(WORLDS);
const spot = (x, y) => num(Math.max(0, Math.min(SHEET.h / 4, Math.round(y / 4))) * GW + Math.max(0, Math.min(GW - 1, Math.round(x / 4))), 3), unspot = s => { const v = val(s); return [(v % GW) * 4, Math.floor(v / GW) * 4]; };

/** Genes are kept to a grid, so what is shared is exactly what was learned. */
export const tidy = genes => genes.map(g => Math.max(-HALF, Math.min(HALF, Math.round(g / STEP))) * STEP);

export function thin(p, eps = 3) { // fewer points, same shape
  if (p.length <= 4) return p; const n = p.length / 2, keep = new Uint8Array(n), go = (a, b) => { let w = 0, at = 0; const ax = p[a * 2], ay = p[a * 2 + 1], dx = p[b * 2] - ax, dy = p[b * 2 + 1] - ay, l = Math.hypot(dx, dy); for (let i = a + 1; i < b; i++) { const qx = p[i * 2] - ax, qy = p[i * 2 + 1] - ay, d = l ? Math.abs(qx * dy - qy * dx) / l : Math.hypot(qx, qy); if (d > w) { w = d; at = i; } } if (w > eps) { keep[at] = 1; go(a, at); go(at, b); } }; keep[0] = keep[n - 1] = 1; go(0, n - 1); return p.filter((_, i) => keep[i >> 1]);
}
export function pack({ strokes, eyes, world = 'grass', genes = null }) {
  const parts = ['f1', String(KEYS.indexOf(world)), String(eyes.length), ...eyes.map(e => spot(e.x, e.y) + num(Math.round(e.r), 1)), ...strokes.map(s => { const p = s.exact ? s.p : thin(s.p);       // thinning twice would change the shape, and with it the walk
    let o = num(s.c, 1) + num(Math.round(s.w / 2), 1); for (let i = 0; i < p.length; i += 2) o += spot(p[i], p[i + 1]); return o; })];
  if (genes) parts.push('g' + '', tidy(genes).map(g => num(Math.round(g / STEP) + HALF, 2)).join('')); return parts.join('-');
}
export function unpack(text) {
  try {
    const parts = text.replace(/^#/, '').split('-'); if (parts[0] !== 'f1') return null; const world = KEYS[+parts[1]], n = +parts[2]; if (!world || !(n >= 0 && n < 20)) return null;
    const eyes = parts.slice(3, 3 + n).map(s => { const [x, y] = unspot(s.slice(0, 3)); return { x, y, r: Math.max(5, val(s[3])) }; }); let rest = parts.slice(3 + n), genes = null; const g = rest.indexOf('g'); if (g >= 0) { const s = rest[g + 1]; if (s.length !== GENES * 2) return null; genes = s.match(/../g).map(q => (val(q) - HALF) * STEP); rest = rest.slice(0, g); }
    if (rest.length > 120) return null; const strokes = rest.map(s => { const p = []; if ((s.length - 2) % 3 || s.length < 5) throw 0; for (let i = 2; i < s.length; i += 3) p.push(...unspot(s.slice(i, i + 3))); return { c: Math.min(8, val(s[0])), w: Math.max(4, val(s[1]) * 2), p, exact: true }; }); return { strokes, eyes, world, genes };
  } catch { return null; }
}
