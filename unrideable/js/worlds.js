// What each course looks like: sky, far things, ground, and who turned up to watch.
// Everything behind the road is painted in screen units and moves slower the further away it is.
const TAU = Math.PI * 2;
export const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const now = () => (calm ? 0 : performance.now() / 1000);
const disc = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
/** Repeats something along the horizon. par: how fast it slides by, step: how far apart. */
function along(s, par, step, each) { const off = s.cam.x * par; for (let i = Math.floor(off / step) - 1; i < (off + s.w) / step + 1; i++) each(i * step - off, i); }
const level = (s, par, base, k = 0.35) => s.h * base - s.cam.y * par * k;

function peaks(s, par, base, amp, step, fill, snow) {
  const { g, w, h, cam } = s, off = cam.x * par, y = level(s, par, base), i0 = Math.floor(off / step) - 1, i1 = Math.ceil((off + w) / step) + 1, wide = step * 0.95;
  const peak = i => ({ x: i * step - off + (hash(i + par * 99) - 0.5) * step * 0.5, y: y - amp * (0.45 + 0.55 * hash(i * 3.7 + par * 50)) });
  g.fillStyle = fill; for (let i = i0; i <= i1; i++) { const p = peak(i); g.beginPath(); g.moveTo(p.x - wide, h + 10); g.lineTo(p.x - wide, y + amp * 0.35); g.lineTo(p.x, p.y); g.lineTo(p.x + wide, y + amp * 0.35); g.lineTo(p.x + wide, h + 10); g.fill(); }
  if (!snow) return; g.fillStyle = snow;
  for (let i = i0; i <= i1; i++) { const p = peak(i), fall = y + amp * 0.35 - p.y, k = 0.27; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + wide * k, p.y + fall * k); g.lineTo(p.x + wide * k * 0.45, p.y + fall * k * 0.8); g.lineTo(p.x + wide * 0.05, p.y + fall * k * 1.25); g.lineTo(p.x - wide * k * 0.4, p.y + fall * k * 0.78); g.lineTo(p.x - wide * k, p.y + fall * k); g.fill(); }
}
function hills(s, par, base, amp, len, fill) { // round ones
  const { g, w, h, cam } = s, y = level(s, par, base); g.fillStyle = fill; g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w + 12; x += 12) { const m = (x + cam.x * par) / len; g.lineTo(x, y - amp * (0.5 + 0.32 * Math.sin(m) + 0.18 * Math.sin(m * 2.3 + par * 40))); } g.lineTo(w + 12, h); g.fill(); return x => { const m = (x + cam.x * par) / len; return y - amp * (0.5 + 0.32 * Math.sin(m) + 0.18 * Math.sin(m * 2.3 + par * 40)); };
}

export const WORLDS = {
  stage: {
    sky: '#f6a8b8', body: '#63cfc0', shade: '#2f9d92', top: '#fffdfb', post: '#1a1446',
    back(s) {
      const { g, w, h } = s; disc(g, w * 0.76, h * 0.24, Math.min(w, h) * 0.12, '#fbd3da');
      peaks(s, 0.05, 0.62, h * 0.34, 260, '#f293a8', '#fffdfb'); peaks(s, 0.12, 0.74, h * 0.2, 210, '#e97993');
      const y = level(s, 0.3, 0.82, 0.33); g.fillStyle = '#cf5f80'; g.fillRect(0, y, w, h);
      along(s, 0.3, 46, (x, i) => { const t = 26 + hash(i) * 44; x += hash(i + 7) * 30; g.beginPath(); g.moveTo(x - t * 0.34, y + 4); g.lineTo(x, y - t); g.lineTo(x + t * 0.34, y + 4); g.fill(); });
    },
  },
  pave: {
    sky: '#f5cc66', body: '#a94f2b', shade: '#7c3519', top: '#f8e9c9', post: '#fffdfb', umbrellas: true,
    back(s) {
      const { g, w, h } = s; disc(g, w * 0.72, h * 0.26, Math.min(w, h) * 0.13, '#fbe9b8');
      let y = level(s, 0.05, 0.66); g.fillStyle = '#efb743'; g.fillRect(0, y, w, h);
      along(s, 0.07, 780, (x, i) => { // a windmill, taking its time
        const k = Math.min(1, h / 700), hx = x + 260 + hash(i) * 200, hy = y - 128 * k, a = now() * 0.5 + i; g.fillStyle = '#d18a2c'; g.beginPath(); g.moveTo(hx - 30 * k, y + 6); g.lineTo(hx - 17 * k, hy); g.lineTo(hx + 17 * k, hy); g.lineTo(hx + 30 * k, y + 6); g.fill(); g.beginPath(); g.moveTo(hx - 21 * k, hy + 2); g.lineTo(hx, hy - 24 * k); g.lineTo(hx + 21 * k, hy + 2); g.fill();
        g.save(); g.translate(hx, hy); g.fillStyle = '#b06f1f'; for (let q = 0; q < 4; q++) { g.save(); g.rotate(a + (q * TAU) / 4); g.fillRect(-2 * k, 0, 4 * k, 84 * k); g.globalAlpha = 0.75; g.fillRect(2 * k, 18 * k, 15 * k, 64 * k); g.restore(); } g.restore();
      });
      y = level(s, 0.16, 0.76); g.fillStyle = '#d88a2f'; g.fillRect(0, y, w, h);
      along(s, 0.16, 58, (x, i) => { if (hash(i * 0.31) < 0.3) return; const t = 90 + hash(i) * 70; g.fillStyle = hash(i + 4) > 0.5 ? '#c26d24' : '#b45f20'; g.beginPath(); g.ellipse(x + 20, y - t * 0.5, 11 + hash(i + 2) * 5, t * 0.56, 0, 0, TAU); g.fill(); });    // poplars
      y = level(s, 0.32, 0.85); g.fillStyle = '#b4602a'; g.fillRect(0, y, w, h); for (let k = 0; k < 9; k++) { g.fillStyle = '#9d4f22'; g.fillRect(0, y + 14 + k * k * 5, w, 3 + k); }    // ploughed
    },
    front(s) { // the weather, naturally
      const { g, w, h } = s, t = now(); g.strokeStyle = '#fffdfb'; g.globalAlpha = 0.45; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 90; i++) { const x = ((hash(i) * 1.4 * w - t * 240 - s.cam.x * 0.5) % (w + 80) + w + 80) % (w + 80) - 40, y = (hash(i + 50) * h + t * (760 + hash(i + 9) * 300)) % (h + 40) - 20; g.moveTo(x, y); g.lineTo(x - 7, y + 24); } g.stroke(); g.globalAlpha = 1;
    },
  },
  muro: {
    sky: '#c9b8f4', body: '#ff8b5e', shade: '#d8613a', top: '#fffdfb', post: '#1a1446',
    back(s) {
      const { g, w, h } = s; disc(g, w * 0.3, h * 0.42, Math.min(w, h) * 0.2, '#ffb27a');
      hills(s, 0.05, 0.6, h * 0.2, 210, '#ac97e8'); const mid = hills(s, 0.11, 0.72, h * 0.18, 170, '#927adb');
      along(s, 0.11, 620, (x, i) => { // a town on a hill, a bell tower too many
        const bx = x + 180 + hash(i) * 160, by = mid(bx) + 14, k = Math.min(1, h / 700); g.fillStyle = '#7b62c8'; for (let q = -4; q <= 4; q++) { const t = (30 + hash(i * 9 + q) * 34 - Math.abs(q) * 5) * k; g.fillRect(bx + q * 24 * k, by - t, 23 * k, t + 16); } g.fillRect(bx - 8 * k, by - 118 * k, 18 * k, 118 * k); g.beginPath(); g.moveTo(bx - 12 * k, by - 116 * k); g.lineTo(bx + 1 * k, by - 144 * k); g.lineTo(bx + 14 * k, by - 116 * k); g.fill();
        g.fillStyle = '#ffd98a'; for (let q = -4; q <= 4; q++) if (hash(i * 5 + q) > 0.45) g.fillRect(bx + (q * 24 + 8) * k, by - 14 * k, 6 * k, 8 * k);
      });
      const near = hills(s, 0.26, 0.87, h * 0.14, 150, '#7558c4'); along(s, 0.26, 74, (x, i) => { if (hash(i * 1.3) < 0.35) return; const t = 66 + hash(i) * 50, y = near(x) + 8; g.fillStyle = '#4b3596'; g.beginPath(); g.moveTo(x - 9, y); g.quadraticCurveTo(x - 13, y - t * 0.6, x, y - t); g.quadraticCurveTo(x + 13, y - t * 0.6, x + 9, y); g.fill(); });     // cypresses
    },
    props(s) { // the chapel at the top, where everybody stops believing
      const { g, course: K } = s, x = 101 * 80, y = K.ground(x); if (x < s.x0 - 200 || x > s.x1 + 200) return; g.fillStyle = '#fffdfb'; g.fillRect(x - 70, y - 120, 140, 122); g.fillStyle = '#e5322d'; g.beginPath(); g.moveTo(x - 84, y - 118); g.lineTo(x, y - 186); g.lineTo(x + 84, y - 118); g.fill(); g.fillStyle = '#1a1446'; g.beginPath(); g.moveTo(x - 20, y + 2); g.lineTo(x - 20, y - 50); g.arc(x, y - 50, 20, Math.PI, 0); g.lineTo(x + 20, y + 2); g.fill(); g.fillRect(x - 3, y - 232, 6, 50); g.fillRect(x - 15, y - 218, 30, 6);
    },
  },
  scale: {
    sky: '#9bdcf8', body: '#2f70c4', shade: '#204f95', top: '#fffdfb', post: '#fffdfb',
    back(s) {
      const { g, w, h } = s; disc(g, w * 0.8, h * 0.2, Math.min(w, h) * 0.1, '#fff4c4');
      let y = level(s, 0.04, 0.56); g.fillStyle = '#3f97dc'; g.fillRect(0, y, w, h); along(s, 0.05, 330, (x, i) => { const bx = x + hash(i) * 240, by = y + 22 + hash(i + 3) * 40; g.fillStyle = '#fffdfb'; g.beginPath(); g.moveTo(bx, by - 34); g.lineTo(bx + 20, by - 3); g.lineTo(bx, by - 3); g.fill(); g.fillRect(bx - 12, by, 36, 4); });     // sails
      const town = (par, base, step, wall, dark, roof) => { const y0 = level(s, par, base); g.fillStyle = dark; g.fillRect(0, y0, w, h); along(s, par, step, (x, i) => { const t = step * (0.7 + hash(i) * 0.9), W = step * (0.86 + hash(i + 1) * 0.2), top = y0 - t; g.fillStyle = hash(i + 2) > 0.45 ? wall : dark; g.fillRect(x, top, W, t + h); if (hash(i + 8) > 0.4) { g.fillStyle = roof; g.beginPath(); g.moveTo(x - 6, top); g.lineTo(x + W * 0.5, top - step * 0.2); g.lineTo(x + W + 6, top); g.fill(); } g.fillStyle = '#2f70c4'; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) if (hash(i * 3 + a * 7 + b) > 0.35) g.fillRect(x + W * (0.2 + a * 0.4), top + t * (0.2 + b * 0.4), W * 0.17, t * 0.2); }); };
      town(0.14, 0.72, 96, '#e9f4fb', '#cfe6f5', '#f3a48b'); town(0.3, 0.9, 150, '#fffdfb', '#f6e9dc', '#e8694a');
      const ly = level(s, 0.3, 0.66); g.strokeStyle = '#1a1446'; g.lineWidth = 1.5; along(s, 0.3, 460, (x, i) => { g.beginPath(); g.moveTo(x, ly); g.quadraticCurveTo(x + 130, ly + 30, x + 260, ly - 6); g.stroke(); for (let q = 1; q < 6; q++) { const px = x + q * 42, py = ly + 26 - Math.abs(q - 3) * 6; g.fillStyle = ['#e5322d', '#ffd02e', '#fffdfb', '#63cfc0'][Math.floor(hash(i * 11 + q) * 4)]; const sw = Math.sin(now() * 2 + q + i) * 3; g.beginPath(); g.moveTo(px, py); g.lineTo(px + 22, py); g.lineTo(px + 22 + sw, py + 32); g.lineTo(px + sw, py + 32); g.fill(); } });   // washing day
    },
  },
  porto: {
    sky: '#39aaa2', body: '#ffc941', shade: '#e29d17', top: '#fffdfb', post: '#1a1446', sea: '#17476f',
    back(s) {
      const { g, w, h } = s; disc(g, w * 0.7, h * 0.2, Math.min(w, h) * 0.09, '#fff0b3');
      const y = level(s, 0.05, 0.62), k = Math.min(1, h / 700), sweep = Math.sin(now() * 0.7);
      along(s, 0.05, 1100, (x, i) => { const lx = x + 420, ly = y - 170 * k; g.fillStyle = '#ffe9a033'; g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx + sweep * 900, ly - 90); g.lineTo(lx + sweep * 900, ly + 130); g.fill(); g.fillStyle = '#eefaf4'; g.beginPath(); g.moveTo(lx - 20 * k, y + 8); g.lineTo(lx - 11 * k, ly + 12 * k); g.lineTo(lx + 11 * k, ly + 12 * k); g.lineTo(lx + 20 * k, y + 8); g.fill(); g.fillStyle = '#e5322d'; g.fillRect(lx - 16 * k, y - 60 * k, 32 * k, 26 * k); g.fillRect(lx - 13 * k, y - 122 * k, 26 * k, 26 * k); g.fillRect(lx - 14 * k, ly - 10 * k, 28 * k, 24 * k); disc(g, lx, ly + 1, 7 * k, '#ffe9a0'); void i; });
      g.fillStyle = '#2b8f8c'; along(s, 0.1, 340, (x, i) => { const cx = x + hash(i) * 120, t = (170 + hash(i + 1) * 60) * k, y1 = y + 30; g.fillRect(cx, y1 - t, 9 * k, t); g.fillRect(cx + 46 * k, y1 - t, 9 * k, t); g.fillRect(cx - 60 * k, y1 - t, 190 * k, 9 * k); g.fillRect(cx + 110 * k, y1 - t, 3 * k, 60 * k); g.beginPath(); g.moveTo(cx, y1 - t); g.lineTo(cx + 27 * k, y1 - t - 40 * k); g.lineTo(cx + 55 * k, y1 - t); g.fill(); });     // cranes
      g.fillStyle = '#227a7d'; g.fillRect(0, y + 26, w, h); g.fillStyle = '#1b6470'; const y2 = level(s, 0.2, 0.8); along(s, 0.2, 520, (x, i) => { const bx = x + 60 + hash(i) * 90, b = Math.sin(now() + i) * 3; g.beginPath(); g.moveTo(bx, y2 - 34 + b); g.lineTo(bx + 300, y2 - 34 + b); g.lineTo(bx + 262, y2 + 20 + b); g.lineTo(bx + 30, y2 + 20 + b); g.fill(); for (let q = 0; q < 5; q++) g.fillRect(bx + 50 + q * 34, y2 - 64 - (hash(i * 5 + q) > 0.5 ? 26 : 0) + b, 31, 60); g.fillRect(bx + 232, y2 - 100 + b, 34, 70); });     // ships
      g.fillStyle = '#17566a'; g.fillRect(0, y2 + 12, w, h);
    },
  },
  luna: {
    sky: '#5d51b4', body: '#ddd7f3', shade: '#b9b0de', top: '#fffdfb', post: '#1a1446', mark: '#fffdfb', suits: true,
    back(s) {
      const { g, w, h } = s; g.fillStyle = '#fffdfb'; for (let i = 0; i < 120; i++) { const x = ((hash(i) * w * 1.3 - s.cam.x * 0.01) % (w + 20) + w + 20) % (w + 20) - 10, r = 0.7 + hash(i + 40) * 1.7; g.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(now() * 0.8 + i)); g.fillRect(x, hash(i + 90) * h * 0.72, r * 1.6, r * 1.6); } g.globalAlpha = 1;
      const R = Math.min(w, h) * 0.17, ex = w * 0.74, ey = h * 0.25; disc(g, ex, ey, R, '#4fb7e8'); g.save(); g.beginPath(); g.arc(ex, ey, R, 0, TAU); g.clip(); g.fillStyle = '#63cf9f'; for (const [a, b, c, d] of [[-0.45, -0.35, 0.42, 0.3], [0.35, -0.1, 0.34, 0.42], [-0.2, 0.5, 0.36, 0.26], [0.1, -0.75, 0.3, 0.16]]) { g.beginPath(); g.ellipse(ex + a * R, ey + b * R, c * R, d * R, a, 0, TAU); g.fill(); } g.strokeStyle = '#fffdfb'; g.lineWidth = R * 0.09; g.lineCap = 'round'; g.beginPath(); g.arc(ex - R * 0.2, ey + R * 0.1, R * 0.7, -0.6, 0.5); g.moveTo(ex - R * 0.7, ey - R * 0.1); g.lineTo(ex - R * 0.2, ey - R * 0.16); g.stroke(); g.fillStyle = '#1a144655'; g.beginPath(); g.arc(ex, ey, R, 0, TAU); g.arc(ex - R * 0.35, ey - R * 0.2, R * 1.05, 0, TAU, true); g.fill('evenodd'); g.restore();     // home
      hills(s, 0.05, 0.66, h * 0.14, 130, '#7a6dcb'); hills(s, 0.13, 0.78, h * 0.12, 100, '#978bdc'); const y = level(s, 0.3, 0.9); g.fillStyle = '#b1a7e6'; g.fillRect(0, y, w, h); along(s, 0.3, 210, (x, i) => { g.fillStyle = '#978bdc'; g.beginPath(); g.ellipse(x + hash(i) * 120, y + 16 + hash(i + 3) * 30, 34 + hash(i + 1) * 40, 7 + hash(i + 2) * 6, 0, 0, TAU); g.fill(); });
    },
    props(s) { // somebody was here first
      const { g, course: K } = s, x = 52 * 80, y = K.ground(x); if (x < s.x0 - 200 || x > s.x1 + 200) return; g.fillStyle = '#ffd02e'; g.strokeStyle = '#1a1446'; g.lineWidth = 5; g.beginPath(); g.moveTo(x - 46, y - 62); g.lineTo(x - 78, y); g.moveTo(x + 46, y - 62); g.lineTo(x + 78, y); g.moveTo(x, y - 60); g.lineTo(x, y); g.stroke(); g.beginPath(); g.roundRect(x - 56, y - 96, 112, 42, 8); g.fill(); g.stroke(); g.fillStyle = '#fffdfb'; g.beginPath(); g.moveTo(x - 40, y - 96); g.lineTo(x - 26, y - 150); g.lineTo(x + 26, y - 150); g.lineTo(x + 40, y - 96); g.closePath(); g.fill(); g.stroke(); disc(g, x, y - 122, 11, '#1a1446');
    },
  },
};
