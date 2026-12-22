// From a scribble to something with muscles.
//
// The drawing is scanned onto a fine grid and closed shapes are filled in. Then a coarse
// lattice of square cells is laid over it. Each cell is a bit of muscle; its corners are
// the points physics moves around.
export const SHEET = { w: 520, h: 380 };
const FINE = 4, FW = SHEET.w / FINE, FH = SHEET.h / FINE;

/** strokes: [{ c: colour index, w: width, p: [x, y, x, y, ...] }] */
export function scan(strokes) {
  const on = new Uint8Array(FW * FH), ink = new Int8Array(FW * FH).fill(-1);
  for (const s of strokes) {
    const r = s.w / 2, p = s.p;
    for (let i = 0; i < p.length; i += 2) {
      const ax = p[Math.max(0, i - 2)], ay = p[Math.max(0, i - 2) + 1], bx = p[i], by = p[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / FINE)), x1 = Math.min(FW - 1, Math.floor((Math.max(ax, bx) + r) / FINE)), y0 = Math.max(0, Math.floor((Math.min(ay, by) - r) / FINE)), y1 = Math.min(FH - 1, Math.floor((Math.max(ay, by) + r) / FINE));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = (x + 0.5) * FINE, py = (y + 0.5) * FINE, t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0; if ((px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2 <= r * r) { on[y * FW + x] = 1; ink[y * FW + x] = s.c; } }
    }
  }
  // whatever the outside can't reach is inside
  const out = new Uint8Array(FW * FH), todo = [];
  const visit = (x, y) => { const i = y * FW + x; if (x >= 0 && y >= 0 && x < FW && y < FH && !on[i] && !out[i]) { out[i] = 1; todo.push(i); } };
  for (let x = 0; x < FW; x++) { visit(x, 0); visit(x, FH - 1); } for (let y = 0; y < FH; y++) { visit(0, y); visit(FW - 1, y); }
  while (todo.length) { const i = todo.pop(), x = i % FW, y = (i - x) / FW; visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1); }
  const solid = new Uint8Array(FW * FH); let area = 0, x0 = FW, x1 = 0, y0 = FH, y1 = 0;
  for (let i = 0; i < solid.length; i++) if (!out[i]) { solid[i] = 1; area++; const x = i % FW, y = (i - x) / FW; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  // the inside takes the colour of whatever surrounds it
  let edge = []; for (let i = 0; i < on.length; i++) if (on[i]) edge.push(i);
  while (edge.length) { const next = []; for (const i of edge) { const x = i % FW; for (const k of [x ? i - 1 : -1, x < FW - 1 ? i + 1 : -1, i - FW, i + FW]) if (k >= 0 && k < ink.length && solid[k] && ink[k] < 0) { ink[k] = ink[i]; next.push(k); } } edge = next; }
  return { solid, ink, stroke: on, area: area * FINE * FINE, box: area ? { x0: x0 * FINE, x1: x1 * FINE, y0: y0 * FINE, y1: y1 * FINE } : null, FW, FH, FINE };
}

export function buildBody(strokes, want = 42) {
  const s = scan(strokes); if (!s.box || s.area < 1500) return null;
  let size = Math.max(17, Math.min(60, Math.sqrt(s.area / want))), best = null;
  for (let tries = 0; tries < 7; tries++) {
    const b = lattice(s, size); if (!best || Math.abs(b.cells.length - want) < Math.abs(best.cells.length - want)) best = b;
    if (b.cells.length > 78) size *= 1.15; else if (b.cells.length < 18 && size > 18) size *= 0.86; else break;
  }
  return best.cells.length >= 3 ? best : null;
}

function lattice(s, size) {
  const { box, solid } = s, w = box.x1 - box.x0, h = box.y1 - box.y0, nx = Math.max(1, Math.ceil(w / size - 0.15)), ny = Math.max(1, Math.ceil(h / size - 0.15));
  const ox = box.x0 - (nx * size - w) / 2, oy = box.y1 - ny * size;                 // stands on its lowest point
  const cover = new Float32Array(nx * ny), per = FINE / size;
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) if (solid[y * FW + x]) { const cx = Math.floor(((x + 0.5) * FINE - ox) / size), cy = Math.floor(((y + 0.5) * FINE - oy) / size); if (cx >= 0 && cy >= 0 && cx < nx && cy < ny) cover[cy * nx + cx] += per * per; }
  const full = Array.from(cover, c => c > 0.27);
  // thin limbs often straddle two columns: if neither half made it, take the better one
  for (let y = 0; y < ny; y++) for (let x = 0; x + 1 < nx; x++) { const i = y * nx + x; if (!full[i] && !full[i + 1] && cover[i] + cover[i + 1] > 0.3) full[cover[i] >= cover[i + 1] ? i : i + 1] = true; }
  for (let x = 0; x < nx; x++) for (let y = 0; y + 1 < ny; y++) { const i = y * nx + x; if (!full[i] && !full[i + nx] && cover[i] + cover[i + nx] > 0.3) full[cover[i] >= cover[i + nx] ? i : i + nx] = true; }
  // join pieces that only touch at a corner, then keep the biggest piece
  for (let y = 0; y + 1 < ny; y++) for (let x = 0; x + 1 < nx; x++) { const a = y * nx + x, b = a + 1, c = a + nx, d = c + 1; if (full[a] && full[d] && !full[b] && !full[c]) full[cover[b] >= cover[c] ? b : c] = true; if (full[b] && full[c] && !full[a] && !full[d]) full[cover[a] >= cover[d] ? a : d] = true; }
  const piece = new Int32Array(nx * ny).fill(-1), sizes = [];
  for (let i = 0; i < full.length; i++) if (full[i] && piece[i] < 0) { const id = sizes.length, todo = [i]; piece[i] = id; let n = 0; while (todo.length) { const k = todo.pop(), x = k % nx; n++; for (const m of [x > 0 ? k - 1 : -1, x < nx - 1 ? k + 1 : -1, k - nx, k + nx]) if (m >= 0 && m < full.length && full[m] && piece[m] < 0) { piece[m] = id; todo.push(m); } } sizes.push(n); }
  const keep = sizes.indexOf(Math.max(...sizes));

  const nodes = [], ids = new Map(), cells = [], node = (gx, gy) => { const k = gy * (nx + 1) + gx; if (!ids.has(k)) { ids.set(k, nodes.length); nodes.push({ x: ox + gx * size, y: oy + gy * size, m: 0 }); } return ids.get(k); };
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (piece[y * nx + x] === keep) { const n = [node(x, y), node(x + 1, y), node(x + 1, y + 1), node(x, y + 1)]; n.forEach(k => { nodes[k].m += 0.25; }); cells.push({ gx: x, gy: y, n }); }
  // squares that hold a little of the drawing but no muscle: they are carried by a neighbour
  const own = new Map(cells.map((c, i) => [c.gy * nx + c.gx, i])), spare = [];
  for (let y = -1; y <= ny; y++) for (let x = -1; x <= nx; x++) { const inside = x >= 0 && y >= 0 && x < nx && y < ny; if (inside && own.has(y * nx + x)) continue; let near = 0, d = Infinity; cells.forEach((c, i) => { const q = (c.gx - x) ** 2 + (c.gy - y) ** 2; if (q < d) { d = q; near = i; } }); if (d <= 2 || (inside && cover[y * nx + x] > 0.01)) spare.push({ gx: x, gy: y, near }); }
  return { size, ox, oy, nx, ny, nodes, cells, cover, box, spare, ink: s.ink, solid, stroke: s.stroke };
}
