// What this page knows of the sheet: lines, kept in squares, once for every level of detail.
import { INK, LEVELS, boxOf, touches } from './rules.js';
import { flat } from './curve.js';

const name = (tx, ty) => (tx + 4096) * 8192 + ty + 4096;
export class Store {
  constructor() { this.levels = LEVELS.map(l => ({ ...l, squares: new Map(), lines: new Map(), seen: new Map() })); }
  get(id) { for (const l of this.levels) { const line = l.lines.get(id); if (line) return line; } }

  /** Puts a line in, and says whether it was news. */
  add(line, level = 0) {
    const l = this.levels[level], was = l.lines.get(line.id); if (was && !!was.gone === !!line.gone) return false; if (was) this.remove(line.id);
    line.level = level; line.box = boxOf(line); l.lines.set(line.id, line);
    const k = name(Math.floor(line.x / l.size), Math.floor(line.y / l.size)), list = l.squares.get(k); if (list) list.push(line); else l.squares.set(k, [line]); return true;
  }
  remove(id) {
    let gone = null; for (const l of this.levels) { const line = l.lines.get(id); if (!line) continue; gone = line; l.lines.delete(id); const list = l.squares.get(name(Math.floor(line.x / l.size), Math.floor(line.y / l.size))); list.splice(list.indexOf(line), 1); }
    return gone;
  }
  forget() { for (const l of this.levels) { l.squares.clear(); l.lines.clear(); l.seen.clear(); } }

  /** The squares that can hold a line that reaches into a box. A line is never longer than a full tank. */
  squares([x0, y0, x1, y1], level) {
    const { size } = this.levels[level], out = [];
    for (let i = Math.floor((x0 - INK) / size); i <= Math.floor((x1 + INK) / size); i++) for (let j = Math.floor((y0 - INK) / size); j <= Math.floor((y1 + INK) / size); j++) out.push([i, j]);
    return out;
  }
  seen(level, i, j) { return this.levels[level].seen.get(name(i, j)) ?? -1; }
  saw(level, i, j, seq) { this.levels[level].seen.set(name(i, j), seq); }
  complete(box, level) { return this.squares(box, level).every(([i, j]) => this.seen(level, i, j) >= 0); }

  /** Lines that touch a box. While a level is still on its way, the others help out. */
  near(box, level, margin = 0) {
    const out = [], full = this.levels[level].lines, known = new Set(), all = this.complete(box, level);
    for (const l of all ? [level] : [level, ...[0, 1, 2].filter(l => l !== level)]) for (const [i, j] of this.squares(box, l)) for (const line of this.levels[l].squares.get(name(i, j)) || []) {
      if (line.gone || !touches(line.box, box, margin) || (l !== level && (full.has(line.id) || known.has(line.id)))) continue;
      out.push(line); if (!all) known.add(line.id);
    }
    return out;
  }

  /** The closest spot on any line, measured on the curve you see. */
  nearest(x, y, reach, level = 0) {
    let best = null; const box = [x - reach, y - reach, x + reach, y + reach];
    for (const line of this.near(box, level)) { const at = spot(line, x, y); if (at.d <= reach && (!best || at.d < best.d)) best = { ...at, line }; }
    return best;
  }
}
export const curveOf = line => line.flat ||= flat(line);
export function spot(line, x, y) {
  const { X, Y, L } = curveOf(line); let best = { d: Math.hypot(x - X[0], y - Y[0]), x: X[0], y: Y[0], along: 0 };
  for (let i = 1; i < X.length; i++) {
    const dx = X[i] - X[i - 1], dy = Y[i] - Y[i - 1], k = Math.max(0, Math.min(1, ((x - X[i - 1]) * dx + (y - Y[i - 1]) * dy) / (dx * dx + dy * dy || 1))), qx = X[i - 1] + dx * k, qy = Y[i - 1] + dy * k, d = Math.hypot(x - qx, y - qy);
    if (d < best.d) best = { d, x: qx, y: qy, along: L[i - 1] + (L[i] - L[i - 1]) * k };
  }
  return best;
}
