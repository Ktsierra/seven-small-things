// Draws the ride: mountains, road, crowd, the bicycle as drawn, and its rider.
import { PPM, LANDMARKS, FINISH_M, HAIRPIN_M, groundY, cliffY, EDGE_X } from './stage.js';
import { WHEEL_R } from './build.js';

export const C = {
  rosa: '#f6a8b8', deep: '#ee8aa0', pale: '#fbd3da', white: '#fffdfb', ink: '#1a1446',
  celeste: '#63cfc0', celesteDark: '#2f9d92', red: '#e5322d', yellow: '#ffd02e', road: '#4a4478',
};
const TAU = Math.PI * 2;
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

export class Scene {
  constructor(canvas) {
    this.cv = canvas;
    this.g = canvas.getContext('2d');
    this.cam = { x: 0, y: 0, z: 1, shake: 0 };
    this.limbs = null;
    this.bits = [];
  }

  resize() {
    const r = this.cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    this.w = r.width || innerWidth; this.h = r.height || innerHeight; this.d = d;
    this.cv.width = this.w * d; this.cv.height = this.h * d;
  }

  begin(ride) {
    this.ride = ride;
    this.limbs = null;
    this.bits = [];
    this.cheer = 0;
    this.cam.z = this.zoom();
    this.cam.x = ride.hip.x + 120; this.cam.y = ride.hip.y + 34;
  }

  zoom() { return Math.max(0.42, Math.min(1.05, Math.min(this.w / 900, this.h / 640))); }

  burst(x, y, n = 8) {
    for (let i = 0; i < n; i++) this.bits.push({ x, y, vx: (Math.random() - 0.4) * 420, vy: -Math.random() * 420, a: Math.random() * 6, s: 3 + Math.random() * 6, t: 0 });
    this.cam.shake = Math.min(14, this.cam.shake + n * 0.8);
  }

  follow(dt) {
    const { hip } = this.ride, c = this.cam;
    const lead = this.w / c.z * 0.12;
    c.x += (hip.x + lead - c.x) * Math.min(1, dt * 6);
    c.y += (hip.y + 34 - c.y) * Math.min(1, dt * 5);
    c.z += (this.zoom() - c.z) * Math.min(1, dt * 3);
    c.shake *= Math.exp(-dt * 6);
  }

  // ------------------------------------------------------------------ frame
  draw(dt) {
    const { g, w, h, d, cam } = this;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = C.rosa; g.fillRect(0, 0, w, h);
    this.sky();
    const sx = (Math.random() - 0.5) * cam.shake, sy = (Math.random() - 0.5) * cam.shake;
    g.setTransform(d * cam.z, 0, 0, d * cam.z, d * (w / 2 - cam.x * cam.z + sx), d * (h * 0.54 - cam.y * cam.z + sy));
    const half = w / 2 / cam.z + 120;
    this.x0 = cam.x - half; this.x1 = cam.x + half;
    this.crowd();
    this.furniture();
    this.road();
    if (this.ghost) this.haunt(dt);
    this.bike(dt);
    this.debris(dt);
  }

  sky() {
    const { g, w, h, cam } = this;
    // sun
    g.fillStyle = C.pale; g.beginPath(); g.arc(w * 0.76, h * 0.24, Math.min(w, h) * 0.12, 0, TAU); g.fill();
    const layer = (par, base, amp, step, fill, snow) => {
      const off = cam.x * par;
      const y = h * base - cam.y * par * 0.35;
      const i0 = Math.floor(off / step) - 1, i1 = Math.ceil((off + w) / step) + 1;
      const peak = i => ({ x: i * step - off + (hash(i + par * 99) - 0.5) * step * 0.5, y: y - amp * (0.45 + 0.55 * hash(i * 3.7 + par * 50)) });
      g.fillStyle = fill;
      for (let i = i0; i <= i1; i++) {
        const p = peak(i), wide = step * 0.95;
        g.beginPath(); g.moveTo(p.x - wide, h + 10); g.lineTo(p.x - wide, y + amp * 0.35); g.lineTo(p.x, p.y); g.lineTo(p.x + wide, y + amp * 0.35); g.lineTo(p.x + wide, h + 10); g.fill();
      }
      if (snow) {
        g.fillStyle = C.white;
        for (let i = i0; i <= i1; i++) {
          const p = peak(i), wide = step * 0.95, fall = y + amp * 0.35 - p.y, k = 0.27;
          g.beginPath(); g.moveTo(p.x, p.y);
          g.lineTo(p.x + wide * k, p.y + fall * k); g.lineTo(p.x + wide * k * 0.45, p.y + fall * k * 0.8);
          g.lineTo(p.x + wide * 0.05, p.y + fall * k * 1.25); g.lineTo(p.x - wide * k * 0.4, p.y + fall * k * 0.78);
          g.lineTo(p.x - wide * k, p.y + fall * k); g.fill();
        }
      }
    };
    layer(0.05, 0.62, h * 0.34, 260, '#f293a8', true);
    layer(0.12, 0.74, h * 0.2, 210, '#e97993', false);
    // pines
    const off = cam.x * 0.3, y = h * 0.82 - cam.y * 0.1;
    g.fillStyle = '#cf5f80';
    g.fillRect(0, y, w, h);
    for (let i = Math.floor(off / 46) - 1; i < (off + w) / 46 + 1; i++) {
      const s = 26 + hash(i) * 44, x = i * 46 - off + hash(i + 7) * 30;
      g.beginPath(); g.moveTo(x - s * 0.34, y + 4); g.lineTo(x, y - s); g.lineTo(x + s * 0.34, y + 4); g.fill();
    }
  }

  road() {
    const { g, ride } = this;
    const G = ride.offroad ? cliffY : groundY;
    const x0 = this.x0, x1 = this.x1;
    const bottom = this.cam.y + this.h / this.cam.z + 200;
    const trace = o => { g.beginPath(); g.moveTo(x0, G(x0) + o); for (let x = x0; x <= x1 + 8; x += 8) g.lineTo(x, G(x) + o); };
    trace(0); g.lineTo(x1 + 8, bottom); g.lineTo(x0, bottom); g.closePath();
    g.fillStyle = C.white; g.fill();
    // stage-profile shading, like the altitude charts in the paper
    g.save(); g.clip();
    g.fillStyle = C.celeste;
    trace(34); g.lineTo(x1 + 8, bottom); g.lineTo(x0, bottom); g.closePath(); g.fill();
    g.fillStyle = C.celesteDark;
    for (let x = Math.floor(x0 / 40) * 40; x < x1; x += 40) { g.globalAlpha = 0.28; g.fillRect(x, G(x) + 34, 14, bottom); }
    g.globalAlpha = 1;
    g.restore();
    // asphalt edge and cobbles
    g.lineWidth = 9; g.strokeStyle = C.ink; g.lineJoin = 'round'; trace(4); g.stroke();
    for (let x = Math.max(24 * PPM, Math.floor(x0 / 22) * 22); x < Math.min(40 * PPM, x1); x += 22) {
      g.fillStyle = C.ink; g.beginPath(); g.roundRect(x, G(x) - 2, 17, 13, 5); g.fill();
      g.fillStyle = '#8d86b8'; g.beginPath(); g.roundRect(x + 2, G(x), 13, 6, 3); g.fill();
    }
    // kilometre posts, in metres because let's be realistic
    g.textAlign = 'center';
    for (let m = Math.max(0, Math.ceil(x0 / PPM / 10) * 10); m <= Math.min(FINISH_M, x1 / PPM); m += 10) {
      const x = m * PPM; if (ride.offroad && x > EDGE_X) break;
      g.fillStyle = C.ink; g.font = '800 26px "Sofia Sans Extra Condensed", sans-serif'; g.fillText(m + ' m', x, G(x) + 68);
    }
  }

  crowd() {
    const { g, ride } = this;
    const G = ride.offroad ? cliffY : groundY;
    const near = ride.hip.x, t = performance.now() / 1000;
    const colors = [C.white, C.yellow, C.celeste, C.red, C.pale, C.ink];
    for (let i = Math.floor(this.x0 / 34); i * 34 < this.x1; i++) {
      const m = (i * 34) / PPM;
      const dense = m < 14 || (m > 60 && m < 82) || (m > 116 && m < 134) || m > 146;
      if (m < -4 || m > 176 || hash(i * 1.7) > (dense ? 0.85 : 0.25)) continue;
      const x = i * 34 + hash(i) * 20;
      if (ride.offroad && x > EDGE_X - 20) continue;
      const close = Math.max(0, 1 - Math.abs(x - near) / 420);
      const hop = close * Math.abs(Math.sin(t * 9 + i)) * 16;
      const s = 0.8 + hash(i + 3) * 0.35, y = G(x) - 2 - hop;
      const col = colors[Math.floor(hash(i + 11) * colors.length)];
      g.fillStyle = C.ink; g.fillRect(x - 6 * s, y - 24 * s, 4 * s, 24 * s + hop); g.fillRect(x + 2 * s, y - 24 * s, 4 * s, 24 * s + hop);
      g.fillStyle = col; g.beginPath(); g.roundRect(x - 10 * s, y - 56 * s, 20 * s, 36 * s, 8 * s); g.fill();
      g.strokeStyle = col; g.lineWidth = 5 * s; g.lineCap = 'round';
      const up = close > 0.15 ? -26 : 14;
      g.beginPath(); g.moveTo(x - 8 * s, y - 50 * s); g.lineTo(x - 17 * s, y + (up - 48) * s); g.moveTo(x + 8 * s, y - 50 * s); g.lineTo(x + 17 * s, y + (up - 48) * s); g.stroke();
      g.fillStyle = ['#f2c49b', '#8a5a3c', '#d99a6c', '#5d3a28'][Math.floor(hash(i + 5) * 4)];
      g.beginPath(); g.arc(x, y - 66 * s, 9 * s, 0, TAU); g.fill();
      if (hash(i + 21) > 0.72) {
        g.strokeStyle = C.ink; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x + 17 * s, y + (up - 40) * s); g.lineTo(x + 17 * s, y - 128 * s); g.stroke();
        g.fillStyle = hash(i) > 0.5 ? C.red : C.yellow;
        const f = Math.sin(t * 7 + i) * 5;
        g.beginPath(); g.moveTo(x + 18 * s, y - 128 * s); g.quadraticCurveTo(x + 34 * s, y - (128 + f) * s, x + 50 * s, y - (122 - f) * s); g.lineTo(x + 50 * s, y - (102 - f) * s); g.quadraticCurveTo(x + 34 * s, y - (106 + f) * s, x + 18 * s, y - 108 * s); g.fill();
      }
    }
  }

  furniture() {
    const { g, ride } = this;
    const arch = (m, text, fill, ink) => {
      const x = m * PPM, y = groundY(x);
      if (x < this.x0 - 300 || x > this.x1 + 300 || (ride.offroad && x > EDGE_X)) return;
      g.fillStyle = fill;
      g.fillRect(x - 150, y - 330, 22, 330); g.fillRect(x + 128, y - 330, 22, 330);
      g.beginPath(); g.roundRect(x - 166, y - 392, 332, 78, 10); g.fill();
      g.fillStyle = ink; g.textAlign = 'center'; g.font = '900 64px "Sofia Sans Extra Condensed", sans-serif'; g.fillText(text, x, y - 332);
    };
    arch(0.2, 'PARTENZA', C.ink, C.white);
    arch(FINISH_M, 'ARRIVO', C.red, C.white);
    // hairpin: chevrons, and a parapet that will not help
    const hx = HAIRPIN_M * PPM, hy = groundY(hx);
    if (hx > this.x0 - 300 && hx < this.x1 + 300) {
      for (let i = 0; i < 3; i++) {
        const x = hx + 60 + i * 66, y = groundY(x) - 70;
        g.fillStyle = C.ink; g.fillRect(x + 22, y + 50, 6, 24);
        g.fillStyle = C.red; g.beginPath(); g.roundRect(x, y, 50, 50, 5); g.fill();
        g.strokeStyle = C.white; g.lineWidth = 9; g.lineJoin = 'miter'; g.beginPath(); g.moveTo(x + 32, y + 9); g.lineTo(x + 16, y + 25); g.lineTo(x + 32, y + 41); g.stroke();
      }
    }
    // landmark names set vertically, as on a stage profile
    for (const l of LANDMARKS) {
      const x = l.m * PPM, y = groundY(x);
      if (l.m === FINISH_M || x < this.x0 - 50 || x > this.x1 + 50 || (ride.offroad && x > EDGE_X)) continue;
      g.strokeStyle = C.ink; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 292); g.stroke();
      g.save(); g.translate(x + 9, y - 110); g.rotate(-Math.PI / 2);
      g.fillStyle = C.ink; g.textAlign = 'left'; g.font = '800 38px "Sofia Sans Extra Condensed", sans-serif'; g.fillText(l.name, 0, 26); g.restore();
    }
  }

  // ------------------------------------------------------------------ bicycle
  /** The other rider. Painted on a sheet of its own first, or every tube would show through the next. */
  haunt(dt) {
    const { g, cv, d, ghost, ride, limbs } = this, s = (this.veil ||= document.createElement('canvas')); if (s.width !== cv.width || s.height !== cv.height) { s.width = cv.width; s.height = cv.height; }
    const v = s.getContext('2d'); v.setTransform(1, 0, 0, 1, 0, 0); v.clearRect(0, 0, s.width, s.height); v.setTransform(g.getTransform());
    this.g = v; this.ride = ghost.ride; this.limbs = ghost.limbs; this.bike(dt); ghost.limbs = this.limbs; this.g = g; this.ride = ride; this.limbs = limbs;
    v.setTransform(1, 0, 0, 1, 0, 0); v.globalCompositeOperation = 'source-atop'; v.fillStyle = '#fffdfb8c'; v.fillRect(0, 0, s.width, s.height); v.globalCompositeOperation = 'source-over';
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.72; g.drawImage(s, 0, 0); g.restore();
    const { head } = ghost.ride; g.fillStyle = C.white; g.textAlign = 'center'; g.font = '900 30px "Sofia Sans Extra Condensed", sans-serif'; g.fillText('Theirs', head.x, head.y - 34); void d;
  }
  bike(dt) {
    const { g, ride } = this;
    drawBike(g, ride);
    this.rider(dt);
  }

  rider(dt) {
    const { g, ride } = this;
    const { hip, chest, head } = ride;
    const L = this.limbs ||= Object.fromEntries(['f0', 'f1', 'h0', 'h1'].map(k => [k, { x: hip.x, y: hip.y + 60, vx: 0, vy: 0 }]));
    const pd = ride.pedals, on = !ride.fallen;
    const crank = 25;
    const place = (n, x, y) => { n.vx = (x - n.x) / Math.max(dt, 1e-3); n.vy = (y - n.y) / Math.max(dt, 1e-3); n.x = x; n.y = y; };
    for (let i = 0; i < 2; i++) {
      const f = L['f' + i], h = L['h' + i], s = i ? Math.PI : 0;
      if (on) {
        if (ride.legs && pd) place(f, pd.x + Math.cos(ride.crank + s) * crank, pd.y + Math.sin(ride.crank + s) * crank);
        else { // legs dangle and paddle
          const w = Math.sin(performance.now() / 180 + s) * 26;
          place(f, hip.x + 34 + w, Math.min(ride.ground(hip.x) - 6, hip.y + 116 - Math.abs(w) * 0.4));
        }
        if (ride.bars && ride.canReach) place(h, ride.bars.x + i * 3, ride.bars.y);
        else { const w = performance.now() / 130 + s; place(h, chest.x + 50 + Math.cos(w) * 22, chest.y - 34 + Math.sin(w) * 24); }
      } else {
        const root = f, reach = 128;
        for (const [n, from, len] of [[root, hip, reach], [h, chest, 92]]) {
          n.vx = Math.max(-1600, Math.min(1600, n.vx)); n.vy = Math.max(-1600, Math.min(1600, n.vy)) + 900 * dt;
          n.x += n.vx * dt; n.y += n.vy * dt;
          const gy = ride.ground(n.x) - 5; if (n.y > gy) { n.y = gy; n.vy = 0; n.vx *= 0.8; }
          const dx = n.x - from.x, dy = n.y - from.y, d = Math.hypot(dx, dy);
          if (d > len) { const nx = from.x + (dx / d) * len, ny = from.y + (dy / d) * len; n.vx += (nx - n.x) * 14; n.vy += (ny - n.y) * 14; n.x = nx; n.y = ny; }
        }
      }
    }
    const limb = (a, b, l1, l2, dir, width, color, joint) => {
      const k = knee(a, b, l1, l2, dir);
      g.strokeStyle = C.ink; g.lineWidth = width + 5; g.lineCap = g.lineJoin = 'round';
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(k.x, k.y); g.lineTo(k.ex, k.ey); g.stroke();
      g.strokeStyle = color; g.lineWidth = width; g.stroke();
      if (joint) { g.fillStyle = joint; g.strokeStyle = C.ink; g.lineWidth = 2.5; g.beginPath(); g.ellipse(k.ex + 5, k.ey + 3, 12, 5.5, 0, 0, TAU); g.fill(); g.stroke(); }
    };
    const skin = '#e8a878';
    limb(hip, L.f1, 62, 64, 1, 11, '#c98a5e', C.ink);
    limb(chest, L.h1, 44, 46, -1, 8, '#c98a5e');
    // torso
    g.strokeStyle = C.ink; g.lineCap = 'round'; g.lineWidth = 34; g.beginPath(); g.moveTo(hip.x, hip.y - 4); g.lineTo(chest.x, chest.y); g.stroke();
    g.strokeStyle = C.yellow; g.lineWidth = 28; g.stroke();
    g.strokeStyle = C.ink; g.lineWidth = 27; g.beginPath(); g.moveTo(hip.x, hip.y - 2); g.lineTo(hip.x + (chest.x - hip.x) * 0.12, hip.y + (chest.y - hip.y) * 0.12); g.stroke();
    // race number
    const a = Math.atan2(chest.y - hip.y, chest.x - hip.x);
    g.save(); g.translate((hip.x + chest.x) / 2, (hip.y + chest.y) / 2); g.rotate(a);
    g.fillStyle = C.white; g.fillRect(-12, -9, 24, 18); g.fillStyle = C.ink; g.textAlign = 'center'; g.font = '900 19px "Sofia Sans Extra Condensed", sans-serif'; g.rotate(Math.PI / 2); g.fillText('63', 0, 7); g.restore();
    limb(hip, L.f0, 62, 64, 1, 12, skin, C.white);
    limb(chest, L.h0, 44, 46, -1, 9, skin);
    // head: helmet, and a face with one opinion
    const ha = Math.atan2(head.y - chest.y, head.x - chest.x) + Math.PI / 2 - 0.35;
    g.save(); g.translate(head.x, head.y); g.rotate(ha);
    g.fillStyle = skin; g.strokeStyle = C.ink; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 14, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = C.red; g.beginPath(); g.moveTo(-17, -1); g.quadraticCurveTo(-17, -19, 2, -19); g.quadraticCurveTo(17, -18, 17, -4); g.closePath(); g.fill(); g.stroke();
    const scared = ride.fallen || ride.offroad || Math.abs(ride.hip.vy) > 260;
    g.fillStyle = C.ink; g.beginPath(); g.arc(7, 2, scared ? 2.6 : 1.8, 0, TAU); g.fill();
    if (scared) { g.beginPath(); g.ellipse(8, 9, 3, 4, 0, 0, TAU); g.fill(); } else { g.lineWidth = 2; g.beginPath(); g.moveTo(5, 8); g.quadraticCurveTo(9, ride.won ? 12 : 9, 12, 7); g.stroke(); }
    g.restore();
  }

  debris(dt) {
    const { g } = this;
    this.bits = this.bits.filter(b => (b.t += dt) < 1.4);
    for (const b of this.bits) {
      b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += dt * 9;
      g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.globalAlpha = Math.min(1, (1.4 - b.t) * 2);
      g.fillStyle = C.ink; g.fillRect(-b.s, -2, b.s * 2, 4); g.restore();
    }
  }
}

function knee(a, b, l1, l2, dir) {
  const dx = b.x - a.x, dy = b.y - a.y, d0 = Math.hypot(dx, dy) || 1e-3, d = Math.min(d0, l1 + l2 - 0.5);
  const ux = dx / d0, uy = dy / d0;
  const p = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - p * p)) * dir;
  return { x: a.x + ux * p + uy * h, y: a.y + uy * p - ux * h, ex: a.x + ux * d, ey: a.y + uy * d };
}

export function drawWheel(g, x, y, a, r = WHEEL_R) {
  g.save(); g.translate(x, y);
  g.fillStyle = 'rgba(255,253,251,.42)'; g.beginPath(); g.arc(0, 0, r - 6, 0, TAU); g.fill();
  g.strokeStyle = C.ink; g.lineWidth = 8; g.beginPath(); g.arc(0, 0, r - 4, 0, TAU); g.stroke();
  g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, r - 13, 0, TAU);
  for (let i = 0; i < 16; i++) { const t = a + (i * TAU) / 16; g.moveTo(Math.cos(t + 0.5) * 7, Math.sin(t + 0.5) * 7); g.lineTo(Math.cos(t) * (r - 13), Math.sin(t) * (r - 13)); }
  g.stroke();
  g.fillStyle = C.ink; g.beginPath(); g.arc(0, 0, 8, 0, TAU); g.fill();
  g.fillStyle = C.yellow; g.beginPath(); g.arc(Math.cos(a) * (r - 24), Math.sin(a) * (r - 24), 5, 0, TAU); g.fill();
  g.restore();
}

export function drawBike(g, ride) {
  const { rear, front, pedals, saddle, bars, report } = ride;
  g.lineCap = g.lineJoin = 'round';
  drawWheel(g, rear.x, rear.y, rear.a); drawWheel(g, front.x, front.y, front.a);
  // chain
  const at = { rear, front, pedals };
  const on = report.chain.filter(k => at[k] && !(k === 'pedals' && !pedals));
  if (on.length > 1 && !report.direct) {
    const pts = on.map(k => at[k]).sort((p, q) => p.x - q.x);
    g.strokeStyle = C.ink; g.lineWidth = 3.5;
    g.setLineDash([5, 4]); g.lineDashOffset = -ride.crank * 14;
    const sag = ride.chainOff ? 46 : 0;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i];
      if (Math.hypot(p.x - q.x, p.y - q.y) > 400) continue;   // it has clearly come off
      const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
      g.beginPath(); g.moveTo(p.x, p.y - 11); g.quadraticCurveTo(mx, my - 11 + sag, q.x, q.y - 11); g.stroke();
      g.beginPath(); g.moveTo(p.x, p.y + 11); g.quadraticCurveTo(mx, my + 11 + sag * 1.6, q.x, q.y + 11); g.stroke();
    }
    g.setLineDash([]);
  }
  // tubes
  const dead = new Set(ride.links.filter(l => l.dead && l.kind === 'tube').map(l => l.a).concat());
  const path = run => {
    g.beginPath(); g.moveTo(run[0].x, run[0].y);
    for (let k = 1; k < run.length; k++) {
      const torn = dead.size && ride.links.some(l => l.dead && l.kind === 'tube' && l.a === run[k - 1] && l.b === run[k]);
      if (torn) g.moveTo(run[k].x, run[k].y); else g.lineTo(run[k].x, run[k].y);
    }
  };
  g.strokeStyle = C.ink; g.lineWidth = 15; for (const t of ride.tubes) { path(t); g.stroke(); }
  g.strokeStyle = C.celeste; g.lineWidth = 9; for (const t of ride.tubes) { path(t); g.stroke(); }
  g.strokeStyle = C.white; g.lineWidth = 2; g.globalAlpha = 0.8; for (const t of ride.tubes) { g.save(); g.translate(-1.5, -2); path(t); g.stroke(); g.restore(); } g.globalAlpha = 1;
  if (pedals) {
    g.strokeStyle = C.ink; g.lineWidth = 6;
    const cx = Math.cos(ride.crank) * 25, cy = Math.sin(ride.crank) * 25;
    g.beginPath(); g.moveTo(pedals.x - cx, pedals.y - cy); g.lineTo(pedals.x + cx, pedals.y + cy); g.stroke();
    g.fillStyle = C.white; g.lineWidth = 4; g.beginPath(); g.arc(pedals.x, pedals.y, 13, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = C.red;
    for (const s of [-1, 1]) { g.fillRect(pedals.x + cx * s - 10, pedals.y + cy * s - 3.5, 20, 7); }
  }
  if (saddle) saddleShape(g, saddle.x, saddle.y);
  if (bars) barsShape(g, bars.x, bars.y);
}

export function saddleShape(g, x, y) {
  g.fillStyle = C.red; g.strokeStyle = C.ink; g.lineWidth = 3.5; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(x - 26, y - 10); g.quadraticCurveTo(x - 24, y + 4, x - 8, y + 3); g.quadraticCurveTo(x + 14, y + 1, x + 31, y - 3); g.quadraticCurveTo(x + 34, y - 9, x + 24, y - 9); g.quadraticCurveTo(x, y - 8, x - 26, y - 10); g.fill(); g.stroke();
}
export function barsShape(g, x, y) {
  g.lineCap = 'round'; g.strokeStyle = C.ink; g.lineWidth = 12; g.beginPath(); g.moveTo(x - 10, y - 2); g.lineTo(x + 14, y - 4); g.quadraticCurveTo(x + 32, y - 2, x + 28, y + 14); g.quadraticCurveTo(x + 24, y + 24, x + 10, y + 22); g.stroke();
  g.strokeStyle = C.red; g.lineWidth = 6; g.stroke();
}
