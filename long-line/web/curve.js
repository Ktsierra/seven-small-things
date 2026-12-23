// Turns the few points of a line into the smooth line you see.
// A bend that was left by tidying a round line up is gentle or short: its angle times its length is small.
// Anything above that was meant as a corner, and stays one.
const SHARP = Math.cos(62 * Math.PI / 180), BEND = 52;

/** The curve as a flat list of cubic pieces: two handles and an end point each, six numbers. */
export function bend({ x, y, p }) {
  const n = p.length / 2, out = new Float32Array(n * 6); let hx = 0, hy = 0;    // the handle that leaves the last point
  for (let i = 0; i < n; i++) {
    const ax = p[i * 2], ay = p[i * 2 + 1], la = Math.hypot(ax, ay), o = i * 6; let tx = 0, ty = 0, lb = 0;
    if (i + 1 < n) {
      const bx = p[i * 2 + 2], by = p[i * 2 + 3]; lb = Math.hypot(bx, by);
      // the shorter neighbour knows the direction best, and handles stay short so straight parts stay straight
      const cos = (ax * bx + ay * by) / (la * lb);
      if (cos > SHARP && Math.acos(Math.min(1, cos)) * Math.min(la, lb) < BEND) { tx = ax * lb / la + bx * la / lb; ty = ay * lb / la + by * la / lb; const t = Math.hypot(tx, ty) || 1; tx /= t; ty /= t; }
    }
    const h = Math.min(la, lb * 2, 200) / 3, nx = x + ax, ny = y + ay;
    out[o] = x + hx; out[o + 1] = y + hy; out[o + 2] = nx - tx * h; out[o + 3] = ny - ty * h; out[o + 4] = nx; out[o + 5] = ny;
    hx = tx * h; hy = ty * h; x = nx; y = ny;
  }
  return out;
}

/** The same curve as points close together: for finding the nearest spot, and for drawing it bit by bit. */
export function flat(line, step = 28) {
  const c = bend(line), X = [line.x], Y = [line.y], L = [0]; let { x, y } = line, l = 0;
  for (let i = 0; i < c.length; i += 6) {
    const [a, b, d, e, f, g] = [c[i], c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5]], n = Math.max(1, Math.min(60, Math.round(Math.hypot(f - x, g - y) / step)));
    let px = x, py = y;
    for (let k = 1; k <= n; k++) { const t = k / n, u = 1 - t, qx = u * u * u * x + 3 * u * u * t * a + 3 * u * t * t * d + t * t * t * f, qy = u * u * u * y + 3 * u * u * t * b + 3 * u * t * t * e + t * t * t * g; l += Math.hypot(qx - px, qy - py); X.push(qx); Y.push(qy); L.push(l); px = qx; py = qy; }
    x = f; y = g;
  }
  return { X, Y, L, length: l };
}

export function trace(path, line, level = 0) {
  path.moveTo(line.x, line.y);
  if (level) { let { x, y } = line; for (let i = 0; i < line.p.length; i += 2) path.lineTo(x += line.p[i], y += line.p[i + 1]); return path; }
  const c = bend(line); for (let i = 0; i < c.length; i += 6) path.bezierCurveTo(c[i], c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5]);
  return path;
}
