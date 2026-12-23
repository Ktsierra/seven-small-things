// The knitting pattern: a grid of colours for the body and one for each sleeve.
// Nothing here is decoration. Every motif is a number from the year.
//
// Colours are numbers into a yarn palette:
//   0 main  1 light  2 accent  3 second accent  4 dark  5..9 the five greens
import { MONTHS, WEEKDAYS } from './data.js';

export const COLS = 108, ROWS = 146, SLEEVE = { cols: 40, rows: 110 };
export const NECK = { half: 18, deep: 20, back: 5 }, SLOPE = 9;       // the neckline, and how far the shoulders drop

const DIGITS = { 0: '0110 1001 1001 1001 1001 1001 0110', 1: '0010 0110 0010 0010 0010 0010 0111', 2: '0110 1001 0001 0010 0100 1000 1111', 3: '1110 0001 0001 0110 0001 0001 1110', 4: '1001 1001 1001 1111 0001 0001 0001', 5: '1111 1000 1000 1110 0001 0001 1110', 6: '0110 1000 1000 1110 1001 1001 0110', 7: '1111 0001 0001 0010 0010 0100 0100', 8: '0110 1001 1001 0110 1001 1001 0110', 9: '0110 1001 1001 0111 0001 0001 0110' };
const art = s => s.trim().split('\n').map(r => r.trim());
const DEER = art(`
  .#..#..#...
  .#..#..#...
  ..###.##...
  ....###....
  ....####...
  ....#####o.
  ....##.....
  #######....
  .######....
  .######....
  .#.#.##....
  .#.#.#.#...
  .#.#.#.#...`);
const HEART = art(`
  .##...##.
  ####.####
  #########
  #########
  .#######.
  ..#####..
  ...###...
  ....#....`);
const FLAKE = art(`
  ...#.#.#...
  ....###....
  .#...#...#.
  ..#..#..#..
  #..#.#.#..#
  .#########.
  #..#.#.#..#
  ..#..#..#..
  .#...#...#.
  ....###....
  ...#.#.#...`);

/** A piece of knitting. Row 0 is the hem, because that's where you start. */
export class Piece {
  constructor(cols, rows, fill = 0) { this.cols = cols; this.rows = rows; this.c = new Uint8Array(cols * rows).fill(fill); this.rib = new Uint8Array(rows); this.notes = new Array(cols * rows).fill(null); }
  set(x, y, c, note) { if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return; const i = y * this.cols + x; this.c[i] = c; if (note) this.notes[i] = note; }
  get(x, y) { return this.c[y * this.cols + x]; }
  row(y, f) { for (let x = 0; x < this.cols; x++) { const c = f(x); if (c >= 0) this.set(x, y, c); } }
  box(x, y, w, h, note) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (x + i >= 0 && x + i < this.cols && y + j < this.rows) this.notes[(y + j) * this.cols + x + i] = note; }
  stamp(rows, x, y, ink, note, flip = false) { rows.forEach((r, j) => [...r].forEach((ch, i) => { const c = typeof ink === 'function' ? ink(ch) : ch === '#' ? ink : -1; if (c >= 0) this.set(x + (flip ? r.length - 1 - i : i), y + rows.length - 1 - j, c, note); })); }
}

const many = (n, w = 'commit') => `${n.toLocaleString('en')} ${w}${n === 1 ? '' : 's'}`;
export const day = d => `${WEEKDAYS[new Date(d + 'T00:00:00Z').getUTCDay()]} ${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}`;

export function knit(y) {
  const b = new Piece(COLS, ROWS), marks = {}; let r = 0;
  const ribbing = (p, n) => { for (let j = 0; j < n; j++) { p.rib[j] = 1; p.row(j, () => (j > n - 4 && j < n - 1 ? 1 : 0)); } return n; };
  const plain = n => { r += n; };
  const dots = (a, c) => { b.row(r, x => (x % 4 === 1 ? a : -1)); b.row(r + 1, x => (x % 2 === 0 ? c : -1)); b.row(r + 2, x => (x % 4 === 3 ? a : -1)); r += 3; };
  const waves = (a, c) => { for (let j = 0; j < 4; j++) b.row(r + j, x => { const k = Math.abs(((x + 3) % 6) - 3); return k === j ? a : k === j - 1 ? c : -1; }); r += 4; };
  r = ribbing(b, 12); plain(1); waves(1, 2); plain(1);

  // twelve trees, one a month, as tall as the month was busy
  marks.trees = r; const top = Math.max(1, ...y.months), tall = 21;
  for (let j = 0; j < tall + 7; j++) b.row(r + j, () => 4);
  y.months.forEach((n, m) => {
    // in the order the year happened, so the current month is on the right
    const at = (m - +y.end.slice(5, 7) + 12) % 12, x0 = at * 9 + 4, h = n ? Math.max(4, Math.round((n / top) * tall)) : 0, note = `${MONTHS[m]}: ${many(n)}`; b.box(at * 9, r, 9, tall + 7, note);
    b.row(r, () => 1);
    if (!h) { b.set(x0, r + 1, 3, note); b.set(x0 - 1, r + 1, 3, note); b.set(x0 + 1, r + 1, 3, note); return; }        // cut down
    b.set(x0, r + 1, 2, note); b.set(x0, r + 2, 2, note);
    for (let j = 0; j < h; j++) { const left = h - 1 - j, w = Math.min(4, Math.floor(left / 5) + (left % 5 > 2 ? 1 : 0) + (left > 0 && left < 5 ? (left > 1 ? 1 : 0) : 0)); for (let i = -w; i <= w; i++) b.set(x0 + i, r + 3 + j, (i * 5 + j * 3 + m * 7) % 13 === 0 && Math.abs(i) < w ? 1 : (j + m) % 2 ? 8 : 7, note); }
    if (m === y.topMonth && y.total) { const t = r + 3 + h; for (const [i, j] of [[0, 0], [0, 1], [0, 2], [-1, 1], [1, 1]]) b.set(x0 + i, t + j, 1, note); }
  });
  r += tall + 7; b.row(r, () => 1); plain(2); dots(2, 1); plain(2);

  // the number
  marks.total = r; const s = y.total.toLocaleString('en'), wide = [...s].reduce((w, c) => w + (c === ',' ? 4 : 10), -2), hearts = Math.max(0, Math.floor((COLS - wide - 8) / 2 / 11)); let x = Math.round((COLS - wide) / 2);
  for (const c of s) { if (c === ',') { for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1], [0, -1], [0, -2]]) b.set(x + i, r + 2 + j, 1); x += 4; continue; } DIGITS[c].split(' ').forEach((row, j) => [...row].forEach((q, i) => { if (q === '1') for (const [a, d] of [[0, 0], [1, 0], [0, 1], [1, 1]]) b.set(x + i * 2 + a, r + 14 - j * 2 - d, 1); })); x += 10; }
  for (let k = 0; k < hearts; k++) for (const side of [-1, 1]) b.stamp(HEART, side < 0 ? Math.round((COLS - wide) / 2) - 13 - k * 11 : Math.round((COLS + wide) / 2) + 4 + k * 11, r + 4, k % 2 ? 3 : 2);
  b.box(0, r, COLS, 17, `${many(y.total)} in a year`); r += 16; plain(2); dots(2, 1); plain(2);

  // the year itself: two stitches by two for every day, Sunday at the top
  marks.year = r; for (let j = 0; j < 18; j++) b.row(r + j, x => (j === 0 || j === 17 ? 1 : x === 0 || x === COLS - 1 ? 1 : 4));
  for (let i = 0; i < 371; i++) { const d = y.days[i], w = Math.floor(i / 7), k = 6 - (i % 7), note = d ? `${day(d.date)}: ${many(d.n)}` : null; for (const [a, c] of [[0, 0], [1, 0], [0, 1], [1, 1]]) b.set(1 + w * 2 + a, r + 2 + k * 2 + c, d ? 5 + d.level : 4, note); }
  r += 18; plain(2); dots(2, 1); plain(2);

  // seven reindeer, one a weekday. The busiest has the red nose
  marks.deer = r; for (let j = 0; j < 16; j++) b.row(r + j, () => (j === 0 || j === 15 ? 4 : 1)); y.weekdays.forEach((n, w) => { const x = w * 15 + 3 + (w > 3 ? 1 : 0), it = w === y.topWeekday && y.total, note = `${WEEKDAYS[w]}s: ${many(n)}${it ? '. That’s why its nose is red' : ''}`; b.box(w * 15 + 1, r, 15, 15, note); b.stamp(DEER, x, r + 2, ch => (ch === '#' || ch === 'o' ? (it ? 6 : 4) : -1), note); if (it) for (const [i, j] of [[9, 7], [10, 7], [9, 8], [10, 8]]) b.set(x + i, r + 2 + j, 0, note); });
  r += 16; plain(1); waves(1, 2); plain(2);
  // snow at the shoulders: six flakes for a year with commits every day, none under the collar
  marks.flakes = r; const flakes = y.active ? Math.max(1, Math.round((y.active / y.days.length) * 6)) : 0, note = `${y.active} days with commits`;
  for (let k = 0; k < 6; k++) { const on = k < flakes, at = [0, 8, 1, 7, 2, 6][k]; b.stamp(FLAKE, at * 12, r, on ? 1 : 4, note); }
  r += 13; for (let j = r; j < ROWS; j++) b.row(j, x => ((x + (j % 8 < 4 ? 0 : 3)) % 6 === 2 && j % 4 === 1 ? 1 : -1));
  marks.top = r;

  // sleeves: a stripe for every day of the longest streak
  const sleeve = () => { const p = new Piece(SLEEVE.cols, SLEEVE.rows); ribbing(p, 11); const room = SLEEVE.rows - 16, each = Math.max(1, Math.ceil(y.streak.n / Math.floor(room / 2))), n = Math.floor(y.streak.n / each), step = Math.max(2, Math.min(9, Math.floor(room / Math.max(1, n)))), fit = Math.min(n, Math.floor(room / step)), note = n ? `Longest streak: ${many(y.streak.n, 'day')}, a stripe for ${each === 1 ? 'each' : `every ${each}`}` : 'No streak yet'; for (let k = 0; k < fit; k++) for (let j = 0; j < Math.max(1, Math.floor(step / 2)); j++) p.row(14 + k * step + j, () => [2, 1, 7, 3][k % 4]); p.box(0, 0, p.cols, p.rows, note); marks.each = each; marks.stripes = fit; return p; };
  return { body: b, left: sleeve(), right: sleeve(), marks };
}

/** Is there any sweater here? The neck is scooped and the shoulders slope. */
export function inside(x, y) {
  const m = Math.abs(x - (COLS - 1) / 2), edge = COLS / 2; if (y >= ROWS) return false;
  if (y > ROWS - SLOPE && m > NECK.half && y - (ROWS - SLOPE) > SLOPE * (1 - (m - NECK.half) / (edge - NECK.half))) return false;
  const k = m / NECK.half; return !(k < 1 && y > ROWS - 1 - NECK.deep * Math.sqrt(1 - k * k));
}
