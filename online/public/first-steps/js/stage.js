// The page the creature walks across.
import { sheet, wax, hatch, rub, rng, mix } from './crayon.js';
import { WORLDS, METRE } from './world.js';

const LOOK = {
  grass: { paper: '#fffefb', sky: '#6db5ea', ground: '#5aa845', edge: '#3f8f4f', sun: true }, hills: { paper: '#fffefb', sky: '#6db5ea', ground: '#86b63d', edge: '#5f8f2c', sun: true },
  steps: { paper: '#fffefb', sky: '#f3b6c8', ground: '#c98a5a', edge: '#8a5532', sun: true }, ice: { paper: '#fbfeff', sky: '#a9cfe8', ground: '#a8dcf2', edge: '#4f9fcf', sun: true },
  moon: { paper: '#232338', sky: '#3a3a5c', ground: '#a9a9b8', edge: '#d9d9e6', sun: false, dark: true },
};
const TILE = 640;

export class Stage {
  constructor(canvas) { this.cv = canvas; this.g = canvas.getContext('2d'); this.cam = 0; this.world = 'grass'; this.marks = []; }
  resize(foot) { const r = this.cv.getBoundingClientRect(); this.d = Math.min(2, devicePixelRatio || 1); this.w = r.width; this.h = r.height; this.cv.width = this.w * this.d; this.cv.height = this.h * this.d; this.base = this.h - foot; this.z = this.full = Math.max(0.42, Math.min(1.15, Math.min(this.w / 900, (this.h - foot) / 520))); this.paint(); }
  set(world) { this.world = world; this.paint(); }
  get dark() { return !!LOOK[this.world].dark; }

  // the scribbled parts are drawn once and reused
  paint() {
    if (!this.w) return; const L = LOOK[this.world], d = this.d, h = 150;
    const band = (hh, fn) => { const c = sheet(TILE * d, hh * d), g = c.getContext('2d'); g.scale(d, d); for (const o of [-TILE, 0, TILE]) { g.save(); g.translate(o, 0); fn(g); g.restore(); } rub(g, 0.8); return c; };
    const T = (n, o) => ({ gap: TILE / n, tile: true, ...o });
    this.sky = band(h, g => { hatch(g, 0, -14, TILE, 66, L.sky, T(66, { width: 11, tilt: 0.9, seed: 4, alpha: 0.8 })); hatch(g, 0, -10, TILE, 78, L.sky, T(40, { width: 7, tilt: 0.7, seed: 8, alpha: 0.5 })); });
    this.soil = band(260, g => { g.fillStyle = L.ground; g.globalAlpha = 0.4; g.fillRect(0, 0, TILE, 260); g.globalAlpha = 1; hatch(g, 0, -6, TILE, 140, L.ground, T(68, { width: 9, tilt: 0.35, seed: 2, alpha: 0.75 })); hatch(g, 0, 116, TILE, 268, L.ground, T(64, { width: 9, tilt: -0.3, seed: 6, alpha: 0.6 })); hatch(g, 0, 0, TILE, 200, L.edge, T(20, { width: 3, tilt: 0.5, seed: 9, alpha: 0.45 })); });
    const s = sheet(260 * d, 260 * d), g = s.getContext('2d'); g.scale(d, d);
    if (L.sun) { const ring = []; for (let a = 0; a < 26; a++) { const t = a / 25 * 6.283 * 3.4, r = 6 + 34 * (a / 25); ring.push(150 + Math.cos(t) * r, 110 + Math.sin(t) * r); } wax(g, ring, '#f4b81c', 17, 5); wax(g, Array.from({ length: 17 }, (_, i) => [150 + 46 * Math.cos(i / 16 * 6.283), 110 + 46 * Math.sin(i / 16 * 6.283)]).flat(), '#ee9a22', 8, 6); for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283 + 0.2, q = i % 2 ? 84 : 98; wax(g, [150 + 62 * Math.cos(a), 110 + 62 * Math.sin(a), 150 + q * Math.cos(a), 110 + q * Math.sin(a)], '#f4b81c', 8, 20 + i); } }
    else { const ring = []; for (let i = 0; i < 40; i++) { const t = i / 39 * 6.283 * 4, r = 5 + 38 * (i / 39); ring.push(150 + Math.cos(t) * r, 110 + Math.sin(t) * r); } wax(g, ring, '#5b9bd8', 15, 5); wax(g, [118, 96, 140, 84, 150, 100, 172, 96], '#5aa845', 13, 7); wax(g, [130, 128, 158, 122, 170, 134], '#5aa845', 12, 8); }
    rub(g, 0.8); this.sun = s;
    const cl = sheet(220 * d, 110 * d), cg = cl.getContext('2d'); cg.scale(d, d); wax(cg, [30, 80, 26, 56, 52, 46, 66, 22, 102, 20, 120, 38, 150, 34, 176, 52, 178, 78, 150, 88, 90, 86, 50, 90, 30, 80], this.dark ? '#5d5d80' : '#9dc9ea', 7, 3); rub(cg, 0.7); this.cloud = cl;
  }

  begin(cx) { this.cam = cx; }
  X = x => (x - this.cam) * this.z + this.w * 0.36;
  Y = y => this.base - y * this.z;

  draw(follow, dt) {
    const { g, d, w, h, z } = this, L = LOOK[this.world], ground = WORLDS[this.world].ground; this.cam += (follow - this.cam) * Math.min(1, dt * 5);
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = L.paper; g.fillRect(0, 0, w, h);
    const slide = (img, par, y) => { const o = ((-this.cam * z * par) % TILE + TILE) % TILE; for (let x = o - TILE; x < w; x += TILE) g.drawImage(img, x, y, TILE, img.height / d); };
    slide(this.sky, 0.06, 0); if (this.dark) { const r = rng(9); g.fillStyle = '#fffbe0'; for (let i = 0; i < 70; i++) { const x = ((r() * 2200 - this.cam * 0.05) % w + w) % w, y = r() * this.base * 0.85, s = 1 + r() * 2; g.fillRect(x, y, s, s); } }
    if (!this.dark) for (let i = 0; i < 5; i++) { const s = 0.7 + ((i * 37) % 5) / 8, span = w + 320, x = ((i * 470 - this.cam * z * 0.14 * s) % span + span) % span - 220; g.drawImage(this.cloud, x, 96 + ((i * 53) % 90), 220 * s, 110 * s); }
    const sz = Math.min(260, w * 0.4); g.drawImage(this.sun, w - sz * 0.92, -sz * 0.06, sz, sz);
    // ground, following the shape of this world
    const x0 = this.cam - (w * 0.4) / z, x1 = this.cam + (w * 0.7) / z, path = new Path2D(); path.moveTo(-10, h + 10); const step = this.world === 'steps' ? 5 : 9;
    for (let x = Math.floor(x0 / step) * step; x <= x1 + step; x += step) path.lineTo(this.X(x), this.Y(ground(x))); path.lineTo(w + 10, h + 10); path.closePath();
    g.save(); g.clip(path); const o = ((-this.cam * z) % TILE + TILE) % TILE, top = this.Y(Math.max(ground(this.cam), 0)) - 90; for (let y = top; y < h; y += 250) for (let x = o - TILE; x < w; x += TILE) g.drawImage(this.soil, x, y, TILE, 260); g.restore();
    g.strokeStyle = L.edge; g.lineCap = g.lineJoin = 'round'; for (const [q, lw, a] of [[0, 5, 0.9], [2.5, 3, 0.5]]) { g.globalAlpha = a; g.lineWidth = lw; g.beginPath(); let s = 0; for (let x = Math.floor(x0 / step) * step; x <= x1 + step; x += step) { const px = this.X(x), py = this.Y(ground(x)) + q + Math.sin(x * 0.21) * 1.1; s++ ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); } g.globalAlpha = 1;
    if (this.world === 'grass' || this.world === 'hills') { g.strokeStyle = L.edge; g.lineWidth = 2.4; g.beginPath(); for (let i = Math.floor(x0 / 23); i < x1 / 23; i++) { const x = i * 23 + ((i * 7919) % 13), q = 5 + ((i * 31) % 7), X = this.X(x), Y = this.Y(ground(x)); g.moveTo(X - 3, Y); g.lineTo(X - 5, Y - q * z); g.moveTo(X, Y); g.lineTo(X + 1, Y - (q + 4) * z); g.moveTo(X + 3, Y); g.lineTo(X + 7, Y - q * z); } g.stroke(); }
    // a flag every metre, a bigger one every five
    g.textAlign = 'center'; for (let m = Math.max(0, Math.ceil(x0 / METRE)); m < x1 / METRE; m++) { const X = this.X(m * METRE), Y = this.Y(ground(m * METRE)), big = m % 5 === 0; g.strokeStyle = this.dark ? '#d9d9e6' : '#5b4634'; g.lineWidth = big ? 4 : 2.5; g.beginPath(); g.moveTo(X, Y); g.lineTo(X, Y - (big ? 74 : 16)); g.stroke(); if (big) { g.fillStyle = ['#d9382c', '#2f74c9', '#ee7d22', '#6f4bab'][(m / 5) % 4]; g.beginPath(); g.moveTo(X + 1, Y - 76); g.lineTo(X + 62, Y - 62); g.lineTo(X + 1, Y - 42); g.fill(); g.fillStyle = '#fffefb'; g.font = '800 16px "Playpen Sans", "Comic Sans MS", cursive'; g.fillText(m ? m : 'Go', X + 20, Y - 55); } }
  }
}
