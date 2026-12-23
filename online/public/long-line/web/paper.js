// The paper: big flat areas of colour with tilted edges, worked out from where they are, so everybody
// sees the same ones and a place can be recognised. Black on any of them has a contrast of at least 7.
const PAIRS = [['#ffc933', '#c9e265'], ['#ff8a5c', '#ff9fc2'], ['#69b4ff', '#b9a1ff'], ['#62dba9', '#6fd6e8']];
const SX = 9200, SY = 7400, LEAN = -0.14, REGION = 7;
export const COLOURS = PAIRS.flat();

const mix = (i, j, k) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const corner = (i, j, k) => { const y = (j - 0.5 + (mix(i, j, k) - 0.5) * 0.52) * SY * k; return [(i - 0.5 + (mix(i, j, k + 1) - 0.5) * 0.56) * SX * k + y * LEAN, y]; };
/** Every area belongs to one of four groups, like a chessboard with four colours, so no two that touch are the same. */
const own = (i, j, k) => i || j ? PAIRS[(i & 1) * 2 + (j & 1)][mix(i, j, k + 2) < 0.5 ? 0 : 1] : PAIRS[0][0];
/** Half of the areas take the colour of their region. That is what's left of them when you look from very far away. */
export const colourOf = (i, j) => Math.max(Math.abs(i), Math.abs(j)) > 2 && mix(i, j, 9) < 0.55 ? own(Math.round(i / REGION), Math.round(j / REGION), REGION) : own(i, j, 1);

function areas(g, [x0, y0, x1, y1], px, k, colour) {
  const heaps = new Map(), sx = SX * k, sy = SY * k, a = Math.min(y0 * LEAN, y1 * LEAN), b = Math.max(y0 * LEAN, y1 * LEAN);
  for (let j = Math.floor(y0 / sy) - 1; j <= Math.ceil(y1 / sy) + 1; j++) for (let i = Math.floor((x0 - b) / sx) - 1; i <= Math.ceil((x1 - a) / sx) + 1; i++) {
    const c = colour(i, j); let path = heaps.get(c); if (!path) heaps.set(c, path = new Path2D());
    path.moveTo(...corner(i, j, k)); path.lineTo(...corner(i + 1, j, k)); path.lineTo(...corner(i + 1, j + 1, k)); path.lineTo(...corner(i, j + 1, k)); path.closePath();
  }
  g.lineWidth = px * 1.5; g.lineJoin = 'round';      // the thin edge covers the seams between neighbours
  for (const [c, path] of heaps) { g.fillStyle = g.strokeStyle = c; g.fill(path); g.stroke(path); }
}
/** Fills whatever is in view. `g` is already set up to draw in units; `px` is the size of a pixel in units, `z` the zoom. */
export function drawPaper(g, box, px, z) {
  const near = Math.max(0, Math.min(1, (z - 0.006) / 0.01)); if (near < 1) areas(g, box, px, REGION, (i, j) => own(i, j, REGION));
  if (near > 0) { g.globalAlpha = near; areas(g, box, px, 1, colourOf); g.globalAlpha = 1; }
}
