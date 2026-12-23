// Yarn and stitches. A knit stitch is a V: two plump, hairy strands leaning on each other.
export const YARNS = [
  { name: 'Classic', wall: '#0e5a45', c: ['#d8342a', '#fff1d6', '#ffbb26', '#f082a0', '#7a1119', '#9b1a1f', '#1c6236', '#2f9450', '#5fca6d', '#c4f7a8'] },
  { name: 'Forest', wall: '#8f2030', c: ['#1f7d4f', '#fff1d6', '#ff5b49', '#ffc13b', '#0c3a27', '#10492f', '#8e1f2c', '#d23541', '#ff7566', '#ffd9bf'] },
  { name: 'Midnight', wall: '#d9822b', c: ['#2a4299', '#f4f0ff', '#ff6d8e', '#7fd0f0', '#141f52', '#1a2869', '#2f6fb8', '#45a7e2', '#93def6', '#ffffff'] },
  { name: 'Bubblegum', wall: '#245a9c', c: ['#ff86b4', '#fff6e6', '#ffe04f', '#8be0c4', '#8c215f', '#a52f72', '#3a6fd0', '#4fa3ee', '#8fe0ee', '#fff3a6'] },
  { name: 'Mustard', wall: '#5a2c5e', c: ['#dd9f1c', '#fff4d8', '#d8432f', '#2f8f8a', '#5a300f', '#734012', '#1f6f73', '#2ea39a', '#7fd6bd', '#eafbd0'] },
];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const LIGHTS = 13, KINDS = 4;         // shades of each colour, and slightly different stitches

/** All the stitches of one size, on one canvas: a row for each colour and kind, a column for each shade. */
export class Wool {
  constructor(yarn, w, h, make = (a, b) => Object.assign(document.createElement('canvas'), { width: a, height: b })) {
    this.w = w; this.h = h; this.pw = Math.ceil(w * 1.5) + 2; this.ph = Math.ceil(h * 2.1) + 3; this.colours = yarn.c.length;
    this.atlas = make(this.pw * LIGHTS, this.ph * KINDS * yarn.c.length); const g = this.atlas.getContext('2d'); let s = 7; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
    yarn.c.forEach((hex, c) => { const base = rgb(hex); for (let k = 0; k < KINDS; k++) { const seed = s; for (let l = 0; l < LIGHTS; l++) { s = seed; g.save(); g.beginPath(); g.rect(l * this.pw, (c * KINDS + k) * this.ph, this.pw, this.ph); g.clip(); g.translate(l * this.pw + this.pw / 2, (c * KINDS + k) * this.ph + this.ph / 2); this.stitch(g, base, 0.42 + (l / (LIGHTS - 1)) * 0.86, rnd); g.restore(); } } });
  }
  stitch(g, base, light, rnd) {
    const { w, h } = this, tone = (k, a = 1) => { const v = base.map(b => { const x = b * light * k; return Math.round(Math.min(255, x > 200 ? 200 + (x - 200) * 0.6 : x)); }); return `rgba(${v},${a})`; };
    for (const side of rnd() < 0.5 ? [-1, 1] : [1, -1]) {
      g.save(); g.translate(side * w * 0.245, 0); g.rotate(side * (0.44 + (rnd() - 0.5) * 0.08)); const len = h * (0.93 + rnd() * 0.06), fat = w * 0.318;
      // the gap behind the strand
      g.fillStyle = tone(0.34, 0.75); g.beginPath(); g.ellipse(0, h * 0.05, fat * 1.12, len * 1.02, 0, 0, 7); g.fill();
      const m = g.createLinearGradient(-fat, -fat * 0.4, fat, fat * 0.4); m.addColorStop(0, tone(0.62)); m.addColorStop(0.3, tone(1.06)); m.addColorStop(0.55, tone(1.16)); m.addColorStop(1, tone(0.58));
      g.fillStyle = m; g.beginPath(); g.ellipse(0, 0, fat, len, 0, 0, 7); g.fill();
      // plies twisting round the strand
      g.lineWidth = Math.max(0.5, w * 0.045); for (let i = -2; i <= 2; i++) { const y = i * len * 0.36; g.strokeStyle = tone(0.76, 0.55); g.beginPath(); g.moveTo(-fat * 0.8, y + len * 0.2); g.quadraticCurveTo(0, y + len * 0.04, fat * 0.8, y - len * 0.2); g.stroke(); }
      if (w > 9) { g.lineWidth = Math.max(0.4, w * 0.018); for (let i = 0; i < 9; i++) { const y = (rnd() * 2 - 1) * len, x = (rnd() * 2 - 1) * fat; g.strokeStyle = tone(rnd() < 0.6 ? 1.35 : 0.7, 0.4); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (rnd() - 0.5) * w * 0.5, y + (rnd() - 0.5) * h * 0.6, x + (rnd() - 0.5) * w * 0.7, y + (rnd() - 0.5) * h); g.stroke(); } }
      g.restore();
    }
  }
  /** light: 0 dark .. 1 bright, 0.62 is plain daylight */
  put(g, c, x, y, light, kind) { const l = Math.max(0, Math.min(LIGHTS - 1, Math.round(light * (LIGHTS - 1)))); g.drawImage(this.atlas, l * this.pw, (c * KINDS + (kind % KINDS)) * this.ph, this.pw, this.ph, x - this.pw / 2, y - this.ph / 2, this.pw, this.ph); }
}
