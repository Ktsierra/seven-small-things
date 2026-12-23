// Draws what doesn't change on every frame: the finished lines, and from far away the paper too.
// Both are painted once, onto tiles, at the zoom you are looking from. After that only the tiles move.
// A tile full of tiny lines takes a while, so it's painted in the back, a few milliseconds at a time.
import { WIDTH, levelFor, touches } from './rules.js';
import { trace } from './curve.js';
import { drawPaper } from './paper.js';

const T = 512, INK = '#15131f';
export const thick = s => Math.max(WIDTH, 1.3 / s);     // from very far a line is thinner than a pixel, so it gets one
export const pathOf = line => line.path ||= trace(new Path2D(), line, line.level);
const canvases = [], canvas = () => { const cv = canvases.pop() || document.createElement('canvas'); cv.width = cv.height = T; return cv; }, giveBack = cv => { if (cv) { if (canvases.length < 24) canvases.push(cv); else cv.width = 0; } };

class Tiles {
  layer = null; under = null; busy = false; left = 0;      // under: the last zoom, shown until this one is painted. left: strokes to spend in this frame,
                                                          // because a canvas only notes down what it's told and does the work later, when nobody is timing it
  drop(layer) { if (layer) for (const t of layer.tiles.values()) { giveBack(t.cv); giveBack(t.back); } }
  box(l, i, j) { const u = T / l.s; return [i * u, j * u, (i + 1) * u, (j + 1) * u]; }

  /** Draws everything in view. `still` is false while the zoom is changing, then slightly blurred tiles will do. */
  draw(g, view, W, H, D, still, budget = 7) {
    const s = view.z * D; let l = this.layer;
    if (!l || l.D !== D || l.s / s > 1.9 || l.s / s < 0.6 || (still && Math.abs(l.s / s - 1) > 1e-6)) { if (l) { if (!this.under || [...l.tiles.values()].some(t => t.cv)) { this.drop(this.under); this.under = l; } else this.drop(l); } l = this.layer = { s, D, level: levelFor(view.z), tiles: new Map() }; }
    const until = performance.now() + budget, k = s / l.s, ox = Math.round(W * D / 2 - view.x * s), oy = Math.round(H * D / 2 - view.y * s), size = T * k, want = [];
    const i0 = Math.floor(-ox / size), i1 = Math.floor((W * D - ox) / size), j0 = Math.floor(-oy / size), j1 = Math.floor((H * D - oy) / size);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      let t = l.tiles.get(i + ',' + j); if (!t) l.tiles.set(i + ',' + j, t = { i, j, cv: null, stale: true }); t.used = until;
      if (t.stale || t.jobs) want.push([Math.hypot((i + 0.5) * size + ox - W * D / 2, (j + 0.5) * size + oy - H * D / 2) + (t.cv ? 1e6 : 0) - (t.jobs ? 1e5 : 0), t]);
    }
    want.sort((a, b) => a[0] - b[0]); this.left = 420; let n = 0; for (const [, t] of want) { if (n && (this.left <= 0 || performance.now() > until)) break; if (!this.paint(l, t, until)) break; n++; }
    this.busy = n < want.length; g.setTransform(1, 0, 0, 1, 0, 0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const t = l.tiles.get(i + ',' + j), x = ox + i * size, y = oy + j * size;
      if (!t.cv) { if (this.under) this.patch(g, x, y, size, s, ox, oy); } else if (!t.empty) { if (k === 1) g.drawImage(t.cv, x, y); else g.drawImage(t.cv, x, y, size, size); }
    }
    if (!this.busy && this.under && still) { this.drop(this.under); this.under = null; }
    const most = (i1 - i0 + 1) * (j1 - j0 + 1) * 2 + 8; if (l.tiles.size > most) for (const [key, t] of [...l.tiles].sort((a, b) => a[1].used - b[1].used).slice(0, l.tiles.size - most)) { if (t.used === until) break; l.tiles.delete(key); giveBack(t.cv); giveBack(t.back); }
  }
  patch(g, x, y, size, s, ox, oy) {
    const u = this.under, k = s / u.s, us = T * k; g.save(); g.beginPath(); g.rect(x, y, size, size); g.clip();
    for (let j = Math.floor((y - oy) / us); j <= Math.floor((y + size - oy) / us); j++) for (let i = Math.floor((x - ox) / us); i <= Math.floor((x + size - ox) / us); i++) { const t = u.tiles.get(i + ',' + j); if (t?.cv && !t.empty) g.drawImage(t.cv, ox + i * us, oy + j * us, us, us); }
    g.restore();
  }
  /** Works on one tile until the time is up. Says whether it's done. */
  paint(l, t, until) {
    const box = this.box(l, t.i, t.j); if (t.stale) { t.stale = false; giveBack(t.back); t.jobs = this.jobs(box, l); t.at = 0; t.back = canvas(); t.g = t.back.getContext('2d'); t.g.setTransform(l.s, 0, 0, l.s, -t.i * T, -t.j * T); this.ready(t.g, l); }
    while (t.at < t.jobs.length) { for (let k = 0; k < 40 && t.at < t.jobs.length; k++) this.job(t.g, t.jobs[t.at++], l); this.left -= 40; if ((this.left <= 0 || performance.now() > until) && t.at < t.jobs.length) return false; } this.left -= 25;
    t.empty = !t.jobs.length; t.jobs = null; giveBack(t.cv); t.cv = t.back; t.back = null; return true;
  }
  /** Something in this box changed: paint its tiles again when there is time. */
  stale(box) { for (const l of [this.layer, this.under]) if (l) for (const t of l.tiles.values()) if (!t.stale && touches(box, this.box(l, t.i, t.j), thick(l.s))) t.stale = true; }
}

export class Ink extends Tiles {
  constructor(store) { super(); this.store = store; }
  ready(g, l) { g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = INK; g.lineWidth = thick(l.s); }
  jobs(box, l) { const list = this.store.near(box, l.level, thick(l.s)); if (touches(box, [-120, -120, 1700, 420])) list.push(null); return list; }
  job(g, line, l) { if (line) g.stroke(pathOf(line)); else this.first(g, l.s / l.D); }
  /** The first dot, and the words next to it. */
  first(g, z) {
    g.fillStyle = INK; g.beginPath(); g.arc(0, 0, Math.max(84, 2.5 / z), 0, 7); g.fill();
    if (z > 0.05) { g.font = '600 168px "Fredoka", "Arial Rounded MT Bold", Arial, sans-serif'; g.textBaseline = 'alphabetic'; g.fillText('It starts here', 24, 330); }
  }
  /** A new line goes on top of the tiles we have. */
  add(line) {
    for (const l of [this.layer, this.under]) if (l) for (const t of l.tiles.values()) { if (t.stale || !touches(line.box, this.box(l, t.i, t.j), thick(l.s))) continue; if (t.jobs) t.jobs.push(line); if (t.cv) { t.empty = false; const g = t.cv.getContext('2d'); g.setTransform(l.s, 0, 0, l.s, -t.i * T, -t.j * T); this.ready(g, l); g.stroke(pathOf(line)); } }
  }
}

/** The paper, for when there are thousands of areas in view. From nearby it's quicker to just draw it. */
export class Paper extends Tiles {
  ready() {} jobs(box) { return [box]; } job(g, box, l) { drawPaper(g, box, 1 / l.s, l.s / l.D); }
}
