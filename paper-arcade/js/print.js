// Draws a card the way a two-ink risograph would print it. The picture is the game
// itself: the machine plays for a moment and the screen is separated into two inks.
import { Machine, SIZE } from './machine.js';
import { qr } from './qr.js';
import { pack, segments } from './card.js';

export const CARD = { w: 1200, h: 768 };       // 100 x 64 mm at 305 dpi
// how light each screen colour prints: 0 both inks, 1 first ink, 2 second ink, 3 bare
// paper. Halves become a screen of dots.
const TONE = [0, 0.5, 1.5, 3, 3, 1, 2, 2, 2.5, 1, 0, 2.5, 1, 0.5, 1, 3];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// simple players, good enough for a photograph
const BOTS = {
  'Long Dog': (n, m) => { const [x, y, dx, , , , , fx, fy] = m.vars; return dx ? (y === fy ? (Math.sign(fx - x) === dx ? 0 : 8) : y < fy ? 8 : 4) : x === fx ? 0 : x < fx ? 2 : 1; }, 'Night Drive': () => 16, Swarm: n => 16 | (Math.floor(n / 40) % 2 ? 1 : 2),
  'Soft Landing': (n, m) => (m.vars[3] > 0.42 ? 16 : 0) | (m.vars[0] > m.vars[5] + 6 && m.vars[2] > -0.35 ? 1 : m.vars[0] < m.vars[5] + 4 && m.vars[2] < 0.35 ? 2 : 0),
  Tower: (n, m) => (Math.abs(m.vars[1] - m.lists[0][m.vars[0]]) < 2.2 ? 16 : 0), 'Well, Well': n => (n % 90 < 40 ? 2 : 1) | (n % 60 > 40 ? 16 : 0),
  'Brick Lane': (n, m) => { const [x, px] = m.vars, t = px - m.vars[15] / 2 + Math.sin(n / 40) * 9; return (t > x + 2 ? 2 : t < x - 2 ? 1 : 0) | (n % 20 < 2 ? 16 : 0); },
  'Rock Bottom': n => [2, 8, 2, 8, 1, 8, 2, 4][Math.floor(n / 16) % 8],
};
const WHEN = { 'Long Dog': 760, 'Night Drive': 78, Swarm: 170, 'Soft Landing': 165, Tower: 420, 'Well, Well': 120, 'Brick Lane': 560, 'Rock Bottom': 150 };

export function photograph(bytes) {
  const m = new Machine(bytes, 11), bot = BOTS[m.title] || (n => [0, 2, 16, 1, 18][Math.floor(n / 15) % 5]);
  let shot = null;
  // an unknown card may be a slow one, so it doesn't get long to pose
  const known = m.title in BOTS, until = performance.now() + (known ? 4000 : 250);
  for (let n = 0, end = WHEN[m.title] || 80; n < end && !m.over && !m.halted && performance.now() < until; n++) { m.frame(bot(n, m)); shot = m.screen.slice(); }
  return shot || m.screen;
}

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const over = (a, b) => hex(rgb(a).map((v, i) => (v * rgb(b)[i]) / 255));

export function separate(screen, [a, b], scale) {
  const c = document.createElement('canvas'); c.width = c.height = SIZE * scale;
  const g = c.getContext('2d'), tones = [over(a, b), a, b, '#fffefa'];
  g.fillStyle = tones[3]; g.fillRect(0, 0, c.width, c.height);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const l = TONE[screen[y * SIZE + x]], base = Math.floor(l), t = base + (l - base > (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16 ? 1 : 0);
    if (t < 3) { g.fillStyle = tones[t]; g.fillRect(x * scale, y * scale, scale, scale); }
  }
  return c;
}

function wrap(g, s, w) {
  // a word longer than the line is broken wherever it has to be
  const words = s.split(' ').flatMap(x => { const bits = []; while (x.length > 1 && g.measureText(x).width > w) { let n = x.length - 1; while (n > 1 && g.measureText(x.slice(0, n)).width > w) n--; bits.push(x.slice(0, n)); x = x.slice(n); } return [...bits, x]; });
  const out = []; let l = ''; for (const word of words) { const t = l ? l + ' ' + word : word; if (g.measureText(t).width > w && l) { out.push(l); l = word; } else l = t; } out.push(l); return out;
}

/** Paints a finished card and returns its canvas, or null if the game is too big to print. */
export async function printCard({ bytes, title, how = '', inks = ['#2b3fd6', '#ff8a2b'] }, site = '') {
  const text = await pack(bytes), code = qr(segments(text, site), { prefer: 18 });
  if (!code || code.version > 30) return null;
  const c = document.createElement('canvas'); c.width = CARD.w; c.height = CARD.h; const g = c.getContext('2d');
  const [a, b] = inks, dark = over(a, b);
  g.fillStyle = '#fffefa'; g.fillRect(0, 0, c.width, c.height);
  // left: colour, title, picture, rules
  const L = 452;
  g.fillStyle = b; g.fillRect(0, 0, L, c.height);
  g.save(); g.beginPath(); g.rect(0, 0, L, c.height); g.clip();       // nothing may spill into the game
  g.textBaseline = 'alphabetic'; g.fillStyle = dark;
  let s = 92; const fam = '"Dela Gothic One", "Arial Black", sans-serif'; do { g.font = `400 ${s}px ${fam}`; s -= 2; } while (g.measureText(title).width > L - 56 && s > 12);
  g.fillText(title, 28, 40 + s * 0.95);
  const art = separate(photograph(bytes), inks, 3), ay = 160;
  g.fillStyle = a; g.fillRect(28 + 9, ay + 9, 396, 396);
  g.drawImage(art, 28, ay, 396, 396);
  g.fillStyle = dark; g.font = '700 29px "M PLUS Rounded 1c", Arial, sans-serif'; wrap(g, how, L - 56).slice(0, 4).forEach((l, i) => g.fillText(l, 28, ay + 452 + i * 37));
  g.restore();
  // right: the game
  const box = CARD.w - L, m = Math.floor((box - 62) / (code.size + 2)), size = m * code.size, qx = L + Math.round((box - size) / 2), qy = Math.round((CARD.h - 54 - size) / 2);
  g.fillStyle = '#14122b'; for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.get(x, y)) g.fillRect(qx + x * m, qy + y * m, m, m);
  g.fillStyle = '#14122b'; g.font = '700 25px "M PLUS Rounded 1c", Arial, sans-serif'; g.textAlign = 'center'; g.fillText(`The whole game is in this square. ${bytes.length} bytes.`, L + box / 2, CARD.h - 24); g.textAlign = 'left';
  c.code = code; c.text = text;
  return c;
}

/** Eight cards on an A4 or Letter page, with cutting guides. */
export function sheet(cards) {
  const c = document.createElement('canvas'); c.width = 2550; c.height = 3300; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  const x0 = (c.width - 2 * CARD.w) / 2, y0 = (c.height - 4 * CARD.h) / 2;
  cards.forEach((k, i) => g.drawImage(k, x0 + (i % 2) * CARD.w, y0 + Math.floor(i / 2) * CARD.h));
  g.strokeStyle = '#9a98b0'; g.lineWidth = 2; g.setLineDash([14, 12]);
  const rows = Math.ceil(cards.length / 2);
  for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(x0 + i * CARD.w, y0 - 40); g.lineTo(x0 + i * CARD.w, y0 + rows * CARD.h + 40); g.stroke(); }
  for (let i = 0; i <= rows; i++) { g.beginPath(); g.moveTo(x0 - 40, y0 + i * CARD.h); g.lineTo(x0 + 2 * CARD.w + 40, y0 + i * CARD.h); g.stroke(); }
  return c;
}
