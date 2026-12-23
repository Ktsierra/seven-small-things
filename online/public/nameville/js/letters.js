// Thirty-six buildings that happen to look like letters and numbers.
//
// Each glyph is the front elevation of a building, 6 units tall, y up.
//   d      outline           holes  openings you can see through (they glow)
//   tops   roofs and other things that sit above the outline: [kind, x, y, size]
//   bare   true if there is no room for windows
// Windows, doors and snow aren't listed: they are worked out from the outline.

export const GLYPHS = {
  A: { d: 'M0 0L2 6.4L3 6.4L5 0L3.6 0L3.2 1.5L1.8 1.5L1.4 0Z', holes: ['M2.05 2.6L2.95 2.6L2.5 4.5Z'], tops: [['cross', 2.5, 6.4, 1]] },
  B: { d: 'M0 0L0 6L2.4 6Q4.1 6 4.1 4.5Q4.1 3.5 3.3 3.1Q4.4 2.7 4.4 1.6Q4.4 0 2.6 0Z', holes: ['M1.35 3.6L1.35 4.9L2.3 4.9Q2.85 4.9 2.85 4.25Q2.85 3.6 2.3 3.6Z', 'M1.35 1.15L1.35 2.5L2.5 2.5Q3.05 2.5 3.05 1.8Q3.05 1.15 2.5 1.15Z'], tops: [['chimney', 0.65, 6, 1]] },
  C: { d: 'M4.5 4.2L3.2 3.9Q3 4.9 2.4 4.9Q1.35 4.9 1.35 3Q1.35 1.1 2.4 1.1Q3 1.1 3.2 2.1L4.5 1.8Q4.1 0 2.4 0Q0 0 0 3Q0 6 2.4 6Q4.1 6 4.5 4.2Z', tops: [['flag', 2.3, 6, 1]] },
  D: { d: 'M0 0L0 6L2 6Q4.6 6 4.6 3Q4.6 0 2 0Z', holes: ['M1.35 1.2L1.35 4.8L2 4.8Q3.2 4.8 3.2 3Q3.2 1.2 2 1.2Z'], tops: [['chimney', 0.65, 6, 1]] },
  E: { d: 'M0 0L0 6L3.9 6L3.9 4.75L1.35 4.75L1.35 3.65L3.4 3.65L3.4 2.4L1.35 2.4L1.35 1.25L3.9 1.25L3.9 0Z', tops: [['spire', 0.7, 6, 1.5]] },
  F: { d: 'M0 0L0 6L3.9 6L3.9 4.75L1.35 4.75L1.35 3.5L3.3 3.5L3.3 2.25L1.35 2.25L1.35 0Z', tops: [['chimney', 3.1, 6, 1], ['chimney', 0.7, 6, 1]] },
  G: { d: 'M4.6 4.2L3.3 4Q3 4.9 2.4 4.9Q1.35 4.9 1.35 3Q1.35 1.1 2.5 1.1L3.3 1.1L3.3 2L2.4 2L2.4 3.15L4.6 3.15L4.6 0L2.4 0Q0 0 0 3Q0 6 2.4 6Q4.2 6 4.6 4.2Z', tops: [['dome', 2.35, 5.9, 1.1]] },
  H: { d: 'M0 0L0 6L1.45 6L1.45 3.75L3.25 3.75L3.25 6L4.7 6L4.7 0L3.25 0L3.25 2.5L1.45 2.5L1.45 0Z', tops: [['spire', 0.72, 6, 1.7], ['spire', 3.98, 6, 1.7]] },
  I: { d: 'M0.1 0L0.4 6L1.6 6L1.9 0Z', tops: [['lighthouse', 1, 6, 1]] },
  J: { d: 'M2.2 6L3.6 6L3.6 1.9Q3.6 0 1.8 0Q0 0 0 1.9L1.35 1.9Q1.35 1.1 1.8 1.1Q2.2 1.1 2.2 1.9Z', tops: [['spire', 2.9, 6, 1.6]] },
  K: { d: 'M0 0L0 6L1.35 6L1.35 3.7L3 6L4.7 6L2.65 3.2L4.8 0L3.15 0L1.35 2.6L1.35 0Z', tops: [['spire', 0.68, 6, 1.55]] },
  L: { d: 'M0 0L0 6L1.45 6L1.45 1.25L4 1.25L4 0Z', tops: [['spire', 0.72, 6, 1.7], ['chimney', 3.3, 1.25, 1]] },
  M: { d: 'M0 0L0 5.4L0.7 6.5L1.4 5.7L2.75 3.4L4.1 5.7L4.8 6.5L5.5 5.4L5.5 0L4.2 0L4.2 3.7L2.75 1.3L1.3 3.7L1.3 0Z', tops: [['star', 2.75, 5.1, 1]] },
  N: { d: 'M0 0L0 6L1.4 6L3.3 2.6L3.3 6L4.6 6L4.6 0L3.2 0L1.3 3.4L1.3 0Z', tops: [['spire', 3.95, 6, 1.5], ['chimney', 0.6, 6, 1]] },
  O: { d: 'M2.6 0Q0 0 0 3Q0 6 2.6 6Q5.2 6 5.2 3Q5.2 0 2.6 0Z', holes: ['M2.6 1.2Q1.35 1.2 1.35 3Q1.35 4.8 2.6 4.8Q3.85 4.8 3.85 3Q3.85 1.2 2.6 1.2Z'], clock: [2.6, 3, 1.15], tops: [['dome', 2.6, 5.9, 0.9]] },
  P: { d: 'M0 0L0 6L2.5 6Q4.4 6 4.4 4.1Q4.4 2.2 2.5 2.2L1.35 2.2L1.35 0Z', holes: ['M1.35 3.35L1.35 4.85L2.4 4.85Q3.05 4.85 3.05 4.1Q3.05 3.35 2.4 3.35Z'], tops: [['flag', 0.7, 6, 1]] },
  Q: { d: 'M3 0.05Q2.8 0 2.6 0Q0 0 0 3Q0 6 2.6 6Q5.2 6 5.2 3Q5.2 1.9 4.75 1.15L5.4 0Z', holes: ['M2.6 1.2Q1.35 1.2 1.35 3Q1.35 4.8 2.6 4.8Q3.85 4.8 3.85 3Q3.85 1.2 2.6 1.2Z'], clock: [2.6, 3, 1.15], tops: [['cross', 2.6, 6, 1]] },
  R: { d: 'M0 0L0 6L2.5 6Q4.4 6 4.4 4.2Q4.4 2.9 3.4 2.5L4.7 0L3.2 0L2.1 2.3L1.35 2.3L1.35 0Z', holes: ['M1.35 3.4L1.35 4.85L2.4 4.85Q3.05 4.85 3.05 4.12Q3.05 3.4 2.4 3.4Z'], tops: [['chimney', 0.65, 6, 1]] },
  S: { d: 'M4.3 4.6L3 4.25Q2.85 4.95 2.15 4.95Q1.45 4.95 1.45 4.4Q1.45 3.95 2.5 3.65Q4.45 3.1 4.45 1.7Q4.45 0 2.3 0Q0.3 0 0 1.6L1.35 1.9Q1.55 1.05 2.3 1.05Q3.05 1.05 3.05 1.6Q3.05 2.1 1.95 2.4Q0.1 2.9 0.1 4.3Q0.1 6 2.15 6Q4 6 4.3 4.6Z', tops: [['chimney', 2.6, 5.9, 1]] },
  T: { d: 'M1.65 0L1.65 4.6L0 4.6L0 6L4.8 6L4.8 4.6L3.15 4.6L3.15 0Z', tops: [['spire', 2.4, 6, 2]] },
  U: { d: 'M0 6L1.45 6L1.45 2Q1.45 1.2 2.35 1.2Q3.25 1.2 3.25 2L3.25 6L4.7 6L4.7 2Q4.7 0 2.35 0Q0 0 0 2Z', tops: [['battlement', 0.72, 6, 1.45], ['battlement', 3.98, 6, 1.45]] },
  V: { d: 'M0 6L1.5 6L2.55 2.1L3.6 6L5.1 6L3.2 0L1.9 0Z', tops: [['dome', 0.75, 5.95, 0.7], ['dome', 4.35, 5.95, 0.7]] },
  W: { d: 'M0 6L1.4 6L2.1 2.4L2.8 4.9L3.8 4.9L4.5 2.4L5.2 6L6.6 6L5.25 0L3.95 0L3.3 2.5L2.65 0L1.35 0Z', tops: [['spire', 0.7, 6, 1.4], ['spire', 5.9, 6, 1.4]] },
  X: { d: 'M0 0L1.7 3.1L0.2 6L1.8 6L2.55 4.4L3.3 6L4.9 6L3.4 3.1L5.1 0L3.5 0L2.55 1.8L1.6 0Z', tops: [['mill', 2.55, 3.05, 1]] },
  Y: { d: 'M1.8 0L1.8 2.5L0 6L1.6 6L2.55 3.9L3.5 6L5.1 6L3.3 2.5L3.3 0Z', tops: [['star', 2.55, 5.5, 0.9]] },
  Z: { d: 'M0 0L0 1.15L2.5 4.75L0.2 4.75L0.2 6L4.5 6L4.5 4.85L2 1.25L4.5 1.25L4.5 0Z', tops: [['chimney', 0.9, 6, 1], ['flag', 3.9, 6, 1]] },
  0: { d: 'M2.1 0Q0 0 0 3Q0 6 2.1 6Q4.2 6 4.2 3Q4.2 0 2.1 0Z', holes: ['M2.1 1.2Q1.3 1.2 1.3 3Q1.3 4.8 2.1 4.8Q2.9 4.8 2.9 3Q2.9 1.2 2.1 1.2Z'], tops: [['dome', 2.1, 5.9, 0.8]] },
  1: { d: 'M0.9 0L0.9 4.2L0 3.8L0 5L1.2 6L2.3 6L2.3 0Z', tops: [['spire', 1.75, 6, 1.2]] },
  2: { d: 'M0 0L0 1.1L2.3 3.3Q2.9 3.9 2.9 4.3Q2.9 4.9 2.2 4.9Q1.5 4.9 1.35 4L0.1 4.2Q0.4 6 2.2 6Q4.2 6 4.2 4.4Q4.2 3.4 3.1 2.4L1.9 1.25L4.2 1.25L4.2 0Z', tops: [['chimney', 3.6, 1.25, 1]] },
  3: { d: 'M0 1.6L1.3 1.9Q1.5 1.1 2.15 1.1Q2.85 1.1 2.85 1.8Q2.85 2.5 2.1 2.5L1.5 2.5L1.5 3.6L2.1 3.6Q2.75 3.6 2.75 4.25Q2.75 4.9 2.1 4.9Q1.5 4.9 1.35 4.2L0.1 4.4Q0.5 6 2.1 6Q4.05 6 4.05 4.4Q4.05 3.5 3.3 3.1Q4.2 2.7 4.2 1.7Q4.2 0 2.15 0Q0.3 0 0 1.6Z', tops: [['flag', 2.1, 6, 1]] },
  4: { d: 'M2.5 0L2.5 1.3L0 1.3L0 2.5L2.3 6L3.8 6L3.8 2.45L4.6 2.45L4.6 1.3L3.8 1.3L3.8 0Z', holes: ['M1.4 2.45L2.5 2.45L2.5 4.2Z'], tops: [['chimney', 3.2, 6, 1]] },
  5: { d: 'M0 1.6L1.3 1.9Q1.5 1.1 2.1 1.1Q2.9 1.1 2.9 2Q2.9 2.8 2.1 2.8Q1.6 2.8 1.4 2.45L0.3 2.6L0.5 6L3.9 6L3.9 4.8L1.65 4.8L1.6 3.7Q1.9 3.9 2.4 3.9Q4.2 3.9 4.2 2Q4.2 0 2.1 0Q0.3 0 0 1.6Z', tops: [['chimney', 1.1, 6, 1]] },
  6: { d: 'M2.2 0Q0 0 0 2.6Q0 4.6 2.2 6L3.8 6Q2.1 4.9 1.7 3.7Q4.3 4.1 4.3 2Q4.3 0 2.2 0Z', holes: ['M2.2 1.1Q1.35 1.1 1.35 1.95Q1.35 2.8 2.2 2.8Q3 2.8 3 1.95Q3 1.1 2.2 1.1Z'], tops: [['flag', 2.8, 6, 1]] },
  7: { d: 'M0.8 0L2.7 4.75L0 4.75L0 6L4.2 6L4.2 4.9L2.3 0Z', tops: [['chimney', 0.7, 6, 1]] },
  8: { d: 'M2.1 0Q0 0 0 1.7Q0 2.7 0.85 3.15Q0.15 3.6 0.15 4.4Q0.15 6 2.1 6Q4.05 6 4.05 4.4Q4.05 3.6 3.35 3.15Q4.2 2.7 4.2 1.7Q4.2 0 2.1 0Z', holes: ['M2.1 1.05Q1.3 1.05 1.3 1.8Q1.3 2.55 2.1 2.55Q2.9 2.55 2.9 1.8Q2.9 1.05 2.1 1.05Z', 'M2.1 3.7Q1.45 3.7 1.45 4.3Q1.45 4.95 2.1 4.95Q2.75 4.95 2.75 4.3Q2.75 3.7 2.1 3.7Z'], tops: [['dome', 2.1, 5.9, 0.7]] },
  9: { d: 'M2.1 6Q4.3 6 4.3 3.4Q4.3 1.4 2.1 0L0.5 0Q2.2 1.1 2.6 2.3Q0 1.9 0 4Q0 6 2.1 6Z', holes: ['M2.1 4.9Q2.95 4.9 2.95 4.05Q2.95 3.2 2.1 3.2Q1.3 3.2 1.3 4.05Q1.3 4.9 2.1 4.9Z'], tops: [['chimney', 1.7, 6, 1]] },
};

// ------------------------------------------------------------------ geometry

export function trace(d, curve = 9) {
  const pts = [];
  for (const [, op, rest] of d.matchAll(/([MLQZ])([^MLQZ]*)/g)) {
    const n = rest.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (op === 'M' || op === 'L') pts.push([n[0], n[1]]);
    if (op === 'Q') {
      const [x0, y0] = pts[pts.length - 1];
      for (let i = 1; i <= curve; i++) { const t = i / curve, u = 1 - t; pts.push([u * u * x0 + 2 * u * t * n[0] + t * t * n[2], u * u * y0 + 2 * u * t * n[1] + t * t * n[3]]); }
    }
  }
  const [a, b] = [pts[0], pts[pts.length - 1]];
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) pts.pop();
  return pts;
}

export function area(p) { let s = 0; for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length]; s += x0 * y1 - x1 * y0; } return s / 2; }

export function inside(x, y, p) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}

const cache = new Map();
export function glyph(ch) {
  if (cache.has(ch)) return cache.get(ch);
  const src = GLYPHS[ch];
  if (!src) return null;
  let outline = trace(src.d);
  if (area(outline) < 0) outline = outline.reverse();       // counter-clockwise, so "outside" is on the right
  const holes = (src.holes || []).map(h => trace(h));
  const solid = (x, y) => inside(x, y, outline) && !holes.some(h => inside(x, y, h));
  const roomFor = (x, y, w, h) => { for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (!solid(x - w / 2 + (w * i) / 4, y - h / 2 + (h * j) / 4)) return false; return true; };
  const xs = outline.map(p => p[0]), width = Math.max(...xs);

  // windows: on every storey, fill each stretch of wall that is wide enough
  const windows = [];
  for (const y of [0.72, 1.85, 2.98, 4.11, 5.24]) {
    let from = null;
    for (let x = 0; x <= width + 0.05; x += 0.05) {
      const ok = roomFor(x, y, 0.62, 0.86);
      if (ok && from === null) from = x;
      if (!ok && from !== null) {
        const to = x - 0.05, n = Math.floor((to - from) / 0.92) + 1;
        for (let k = 0; k < n; k++) {
          const wx = n === 1 ? (from + to) / 2 : from + ((to - from) * k) / (n - 1);
          if (!windows.some(w => w[1] === y && Math.abs(w[0] - wx) < 0.8)) windows.push([wx, y]);
        }
        from = null;
      }
    }
  }
  // the ground-floor opening nearest the middle becomes the front door
  const ground = windows.filter(w => w[1] < 1);
  const door = ground.sort((a, b) => Math.abs(a[0] - width / 2) - Math.abs(b[0] - width / 2))[0] || null;

  // snow: every run of outline that faces the sky
  const drifts = [];
  const n = outline.length;
  const up = i => { const a = outline[i], b = outline[(i + 1) % n]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return -(b[0] - a[0]) / l; };
  const start = [...Array(n).keys()].find(i => up(i) <= 0.42);
  let run = null;
  for (let k = 0; k <= n; k++) {
    const i = (start + k) % n;
    if (up(i) > 0.42 && k < n) { run ||= [outline[i]]; run.push(outline[(i + 1) % n]); } else if (run) { drifts.push(run); run = null; }
  }
  // ledges inside the openings catch snow too, but only a dusting: leave them clear

  const g = { ch, outline, holes, width, windows: windows.filter(w => w !== door), door, drifts, tops: src.tops || [], clock: src.clock || null, height: Math.max(...outline.map(p => p[1])) };
  cache.set(ch, g);
  return g;
}

// Letters that don't come apart into a plain one and an accent, and two whole alphabets
// that people's names are written in. Spelled the way passports usually do it.
const SPELL = Object.fromEntries(('ß SS Ø O Ł L Æ AE Œ OE Đ D Ð D Þ TH Ħ H Ŧ T Ŋ N ı I Ə E '
  + 'А A Б B В V Г G Ґ G Д D Ђ DJ Е E Є YE Ж ZH З Z И I І I Ј J К K Л L Љ LJ М M Н N Њ NJ О O П P Р R С S Т T Ћ C У U Ф F Х KH Ц TS Ч CH Џ DZ Ш SH Щ SHCH Ъ _ Ы Y Ь _ Э E Ю YU Я YA '
  + 'Α A Β V Γ G Δ D Ε E Ζ Z Η I Θ TH Ι I Κ K Λ L Μ M Ν N Ξ X Ο O Π P Ρ R Σ S Τ T Υ Y Φ F Χ CH Ψ PS Ω O').split(' ').reduce((l, x, i, all) => (i % 2 ? l : [...l, [x, all[i + 1].replace('_', '')]]), []));

/** "José-María 2" -> ["JOSE", "MARIA", "2"]. Nothing that can be built is left out. */
export function words(text) {
  return [...text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase()].map(c => SPELL[c] ?? c).join('').split(/[^A-Z0-9]+/).filter(Boolean);
}
export const slug = text => words(text).join('-').toLowerCase();

/** The words arranged in at most four rows. Short words share one, very long ones are broken. */
export function rows(text, most = 4) {
  const w = words(text).flatMap(x => { const n = Math.ceil(x.length / 12), k = Math.ceil(x.length / n); return Array.from({ length: n }, (_, i) => x.slice(i * k, i * k + k)); });
  if (w.length <= most) return w;
  // of all the ways to break the lines, take the one whose longest line is shortest
  const len = (a, b) => w.slice(a, b).join(' ').length, best = [];          // best[r][i]: the first i words in r rows
  for (let r = 0; r <= most; r++) { best.push([]); for (let i = 0; i <= w.length; i++) { let q = r ? null : { long: i ? Infinity : 0, from: [] }; if (r) for (let j = 0; j <= i; j++) { const long = Math.max(best[r - 1][j].long, j < i ? len(j, i) : 0); if (!q || long < q.long) q = { long, from: j < i ? [...best[r - 1][j].from, j] : best[r - 1][j].from }; } best[r].push(q); } }
  const cut = [...best[most][w.length].from, w.length];
  return cut.slice(0, -1).map((c, i) => w.slice(c, cut[i + 1]).join(' '));
}

export function seeded(text) {
  let h = 2166136261;
  for (const c of text) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h |= 0; h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
