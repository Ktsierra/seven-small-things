// Makes web/doodles.json, the drawing every sheet opens with.
// It takes the pictures from book.mjs and lets them grow from the first dot like a plant: each one
// looks for a free place close to home, and a line finds its way there through the empty paper.
import { writeFileSync } from 'node:fs';
import { INK, NEAR, POINTS, boxOf, lengthOf, nearest, opening } from '../web/rules.js';
import { BOOK } from './book.mjs';
import { picture, points, smooth, toLine } from './pen.mjs';

let s = +process.argv[2] || 9; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647, between = (a, b) => a + (b - a) * rnd(), MM = 4;

// Nearest to home first. The arrow says where it would like to be: the sky is up, the sea is down,
// the town is on the left and the animals live on the right.
const N = [0, -1], S = [0, 1], W = [-1, 0], E = [1, 0], O = [0, 0];
const ORDER = [
  ['cat', E], ['house', W], ['whale', S], ['kite', N], ['bicycle', W], ['tree', O], ['elephant', E], ['cup', O], ['snail', E], ['balloon', N], ['hooked', S], ['people', W],
  ['rocket', N], ['castle', W], ['dog', E], ['boat', S], ['stairs', W], ['heart', O], ['umbrella', N], ['octopus', S], ['cactus', E], ['washing', W], ['sun', N], ['giraffe', E],
  ['icecream', O], ['waves', S], ['hello', O], ['star', N], ['spider', O], ['mushroom', E], ['train', W], ['jellyfish', S], ['rabbit', E], ['airship', N], ['glasses', O], ['duck', S],
  ['bulb', O], ['skyline', W], ['daisy', E], ['moon', N], ['teapot', O], ['walk', W], ['submarine', S], ['dinosaur', E], ['plane', N], ['mountains', E], ['anchor', S], ['cake', O],
  ['penguin', E], ['cloud', N], ['car', W], ['island', S], ['ghost', O], ['lighthouse', S], ['turtle', S], ['butterfly', N], ['robot', W], ['hedgehog', E], ['gulls', N], ['phone', O],
  ['face', W], ['tent', E], ['fire', E], ['swan', S], ['crown', O], ['flamingo', E], ['coaster', W], ['comet', N], ['apple', O], ['waving', W], ['sheep', E], ['windmill', W],
  ['bird', N], ['note', O], ['tulip', E], ['snake', E], ['hand', N], ['cherries', O], ['ladder', W], ['pear', O], ['pine', E], ['loops', O], ['spiral', O],
  ['star', N], ['pine', E], ['heart', O], ['waves', S], ['gulls', N], ['daisy', E], ['spiral', S], ['loops', W], ['tree', W], ['pine', E], ['star', W],
];

// ---------------------------------------------------------------- the paper, as a grid of centimetres
const C = 10, R = 420, G = R * 2 + 1, taken = new Uint8Array(G * G), ends = new Uint8Array(G * G);      // ends: where a new line may join
const cell = (x, y) => (Math.round(y / C) + R) * G + Math.round(x / C) + R, inside = (x, y) => Math.abs(x) < R * C - 60 && Math.abs(y) < R * C - 60;
function dots(pts, each) { for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / 8)); for (let k = 0; k <= n; k++) each(a + (c - a) * k / n, b + (d - b) * k / n); } }
function round(x, y, r, f) { const m = Math.ceil(r / C); for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) if (i * i + j * j <= (r / C) ** 2 && inside(x + i * C, y + j * C)) f(cell(x + i * C, y + j * C)); }
const GAP = 34;
function put(pts, joinable) { dots(pts, (x, y) => round(x, y, GAP, k => { taken[k] = 1; })); if (joinable) dots(pts, (x, y) => round(x, y, GAP + C, k => { ends[k] = 1; })); }
const free = pts => { let ok = true; dots(pts, (x, y) => { if (ok && (!inside(x, y) || taken[cell(x, y)])) ok = false; }); return ok; };

// ---------------------------------------------------------------- lines
const lines = [], join = [];      // join: the points of each line that others may start on
function add(name, from, pts, joinable = pts) {
  const l = toLine(pts, MM), need = lengthOf(l.p);
  if (from >= 0) { const n = nearest(lines[from], l.x, l.y); if (n.d > NEAR - 12) throw new Error(`${name} starts ${Math.round(n.d / 4)} mm from its parent`); }
  else if (Math.hypot(l.x, l.y) > NEAR) throw new Error(name + ' does not start on the dot');
  if (need > INK || l.p.length > POINTS * 2) throw new Error(`${name} needs ${Math.round(need / MM)} mm of ink`);
  lines.push({ name, from, ...l }); join.push(joinable && toLine(joinable, MM)); put(pts, true); return lines.length - 1;
}
/** Where the nearest line that may be joined is, seen from a point. */
function joinAt(x, y) { let best = { d: Infinity }; join.forEach((l, i) => { if (!l) return; const n = nearest(l, x * MM, y * MM); if (n.d < best.d) best = { d: n.d, x: n.x / MM, y: n.y / MM, i }; }); return best; }

/** The way through the empty paper from a place to the closest line, over hills so that it wanders. */
function route(x0, y0) {
  const hill = (() => { const a = between(0, 9), b = between(0, 9); return (i, j) => 2.2 + Math.sin(i / 7 + a) * Math.cos(j / 9 + b) + Math.sin((i + j) / 13 + b); })();
  const from = cell(x0, y0), cost = new Float32Array(G * G).fill(Infinity), back = new Int32Array(G * G).fill(-1), heap = [[0, from]]; cost[from] = 0;
  const push = v => { let i = heap.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], v = heap.pop(); if (heap.length) { heap[0] = v; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return top; };
  while (heap.length) {
    const [d, k] = pop(); if (d > cost[k]) continue; if (d > 260) return null;
    if (ends[k] && k !== from) { const way = []; for (let q = k; q >= 0; q = back[q]) way.push([(q % G - R) * C, (Math.floor(q / G) - R) * C]); return way; }
    if (taken[k] && d > 6) continue;
    const i = k % G, j = Math.floor(k / G); if (i < 8 || j < 8 || i > G - 9 || j > G - 9) continue;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const q = k + a + b * G, c = d + hill(i + a, j + b) * Math.hypot(a, b) * (taken[q] ? 5 : 1); if (c < cost[q]) { cost[q] = c; back[q] = k; push([c, q]); } }
  }
  return null;
}
/** Takes the corners out of a route, and gives it a loop where there is room for one. */
function lively(way, step = 58, loops = true) {
  const pts = [way[0]]; let left = 0; for (let i = 1; i < way.length; i++) { left += Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]); if (left > step) { pts.push(way[i]); left = 0; } }
  if (pts.length > 1 && left < step / 2) pts.pop(); pts.push(way.at(-1)); let out = smooth(pts);
  if (loops && rnd() < 0.55) for (let tries = 0; tries < 14; tries++) {
    const i = Math.floor(between(out.length * 0.2, out.length * 0.8)), a = out[i - 2], b = out[i + 2]; if (!a || !b) break; const r = between(20, 32), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d, side = rnd() < 0.5 ? 1 : -1;
    const cx = out[i][0] - uy * r * side, cy = out[i][1] + ux * r * side, ring = Array.from({ length: 25 }, (_, k) => { const t = k / 24 * Math.PI * 2; return [out[i][0] + ux * Math.sin(t) * r - uy * side * (1 - Math.cos(t)) * r + ux * k * 0.7, out[i][1] + uy * Math.sin(t) * r + ux * side * (1 - Math.cos(t)) * r + uy * k * 0.7]; });
    if (!free(ring) || Math.hypot(cx, cy) < 60) continue; const [sx, sy] = [ring[24][0] - out[i][0], ring[24][1] - out[i][1]];
    out = [...out.slice(0, i), ...ring, ...out.slice(i + 1).map(([x, y], k) => { const f = Math.max(0, 1 - k / 12); return [x + sx * f, y + sy * f]; })]; break;
  }
  return out;
}

// ---------------------------------------------------------------- growing
// Room for the words next to the first dot, then six long lines in all directions.
for (let x = -20; x < 330; x += 8) for (let y = 40; y < 96; y += 8) round(x, y, 14, k => { taken[k] = 1; });
for (const d of ['0 0 ~ 60 -50, 140 -70, 230 -30, 300 -80, 270 -140, 220 -110, 260 -50, 360 -50, 470 -110, 580 -90, 660 -20, 760 -10',
  '0 0 ~ -10 -80, 40 -160, 20 -260, -50 -300, -60 -230, 10 -220, 60 -320, 40 -430, 100 -520, 80 -620',
  '0 0 ~ -70 -40, -150 -90, -260 -60, -330 -130, -430 -150, -470 -90, -410 -60, -400 -130, -500 -190, -620 -170, -740 -220',
  '0 0 ~ -60 60, -160 80, -210 160, -330 180, -400 120, -500 170, -520 250, -450 260, -460 190, -580 200, -700 160',
  '0 0 ~ -10 70, -60 150, -20 240, -80 330, -30 420, 40 400, 20 340, -40 380, -60 500, 0 600',
  '0 0 ~ 70 20, 120 0, 200 6, 380 20, 440 90, 400 190, 470 270, 540 250, 520 190, 460 220, 520 330, 640 340, 740 400']) add('', -1, points(d));

/** How close a new line comes to everything else, apart from where it starts and where it ends. */
function clear(path, parent, place) {
  const far = (p, l) => { const [a, b, c, d] = l.box ||= boxOf(l), x = p[0] * MM, y = p[1] * MM; return x < a - 100 || x > c + 100 || y < b - 100 || y > d + 100 ? 99 : nearest(l, x, y).d / MM; }, own = place.map(l => toLine(l.pts, MM)), start = path[0], end = path.at(-1), dense = []; dots(path, (x, y) => dense.push([x, y]));
  for (const p of dense) {
    const a = Math.hypot(p[0] - start[0], p[1] - start[1]), b = Math.hypot(p[0] - end[0], p[1] - end[1]);
    if (lines.some((l, k) => (k !== parent || a > 46) && far(p, l) < (a < 46 ? 14 : 23))) return false;
    if (b > 44 && own.some(l => far(p, l) < 23)) return false;
  }
  return true;
}
function grow(name, [wx, wy], out = 0) {
  const art = BOOK[name], places = []; art.drawn ||= (() => { const p = picture(art), k = Math.min(1.12, 1330 / p.length); return p.lines.map(l => ({ ...l, pts: l.pts.map(([u, v]) => [u * k, v * k]) })); })();
  for (let t = 0; t < 9000; t++) {
    const flip = name !== 'hello' && name !== 'note' && rnd() < 0.5 ? -1 : 1, turn = art.grow === 'any' ? between(-0.25, 0.25) : name === 'rocket' ? 0.35 : between(-0.03, 0.03), reach = 500 + out + t * 0.3, a = between(0, 7), d = Math.sqrt(rnd()) * reach, x = Math.cos(a) * d * 1.45, y = Math.sin(a) * d;
    const score = Math.hypot(x / 1.45, y) - (wx * x / 1.45 + wy * y) * 0.55; if (places.length >= 60 && score > places.at(-1).score) continue;
    const near = places.findIndex(p => Math.hypot(p.x - x, p.y - y) < 110); if (near >= 0 && places[near].score < score) continue;
    const place = art.drawn.map(l => ({ ...l, pts: l.pts.map(([u, v]) => { u *= flip; return [x + u * Math.cos(turn) - v * Math.sin(turn), y + u * Math.sin(turn) + v * Math.cos(turn)]; }) }));
    if (place.every(l => free(l.pts))) { if (near >= 0) places.splice(near, 1); places.push({ score, place, x, y }); places.sort((p, q) => p.score - q.score); if (places.length > 60) places.pop(); }
  }
  for (const { place, x, y } of places) {
    // the picture may not cross its own way home, so it claims its place first
    const before = taken.slice(); for (const l of place) dots(l.pts, (x, y) => round(x, y, 26, k => { taken[k] = 1; })); round(x, y, 40, k => { taken[k] = before[k]; });
    const way = route(x, y); taken.set(before); if (!way) continue;
    const j = joinAt(...way[0]); way[0] = [j.x, j.y]; way[way.length - 1] = [x, y];
    const path = [58, 58, 44, 32, 22, 14].reduce((got, step) => { if (got) return got; const p = lively(way, step, step > 30); return clear(p, j.i, place) ? p : null; }, null); if (!path) continue;
    const [main, ...kids] = place, whole = [...path, ...main.pts.slice(1)], l = lengthOf(toLine(whole, MM).p);
    const me = l < INK - 40 ? add(name, j.i, whole, path) : add(name, add('', j.i, path), main.pts, main.pts.slice(0, 2)), ids = [me];
    for (const k of kids) ids.push(add('', ids[k.from], k.pts, null)); return true;
  }
  if (!out) return grow(name, [wx, wy], 1500); console.log('no room for', name);
}
// What the page calls them, when somebody asks.
const NAMES = { dog: 'a sleeping dog', cup: 'a cup of something hot', hooked: 'a fish on a hook', people: 'three people holding hands', stairs: 'somebody on the stairs', octopus: 'an octopus with glasses', washing: 'the washing', icecream: 'an ice cream', waves: 'waves', hello: 'a hello', airship: 'a hot-air balloon', glasses: 'a pair of glasses', bulb: 'a light bulb', walk: 'somebody walking a dog', plane: 'a paper plane', mountains: 'a mountain', anchor: 'an anchor', cloud: 'a rain cloud', island: 'a desert island', gulls: 'gulls', phone: 'a telephone', fire: 'a campfire', coaster: 'a rollercoaster', comet: 'a shooting star', apple: 'an apple', waving: 'somebody waving', note: 'a tune', hand: 'a hand with a balloon', cherries: 'cherries', pine: 'a fir tree', loops: 'loops', elephant: 'an elephant', umbrella: 'an umbrella' };
const want = +process.argv[3] || 260; for (const [name, to] of ORDER) if (lines.length < want) grow(name, to);
const first = boxes(); function boxes() { return lines.map(boxOf).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]); }
// Last, a few loose ends that point further out.
for (let i = 0; i < 9; i++) {
  const a = i / 9 * Math.PI * 2 + 0.3; let at = null; for (let d = 3600; d > 300 && !at; d -= 20) { const x = Math.cos(a) * d * 1.1, y = Math.sin(a) * d * 0.8; if (inside(x, y) && ends[cell(x, y)]) at = [x, y]; } if (!at) continue;
  const j = joinAt(...at), pts = [[j.x, j.y]]; let w = a, x = j.x, y = j.y; for (let k = 0; k < 14; k++) { w = a + Math.sin(k * 0.9 + i) * 0.8; x += Math.cos(w) * 72; y += Math.sin(w) * 72; if (!inside(x, y) || (k > 1 && taken[cell(x, y)])) break; pts.push([x, y]); }
  if (pts.length > 5) add('', j.i, lively(pts));
}

const out = lines.map(l => [l.name && (NAMES[l.name] || 'a ' + l.name), l.from + 1, l.x, l.y, l.p]);
writeFileSync(process.env.OUT || new URL('../web/doodles.json', import.meta.url), '{"lines":[\n' + out.map(l => JSON.stringify(l)).join(',\n') + '\n]}\n');
const all = opening({ lines: out }); console.log(lines.length, 'lines,', new Set(all.filter(l => l.name).map(l => l.name)).size, 'different pictures,', Math.round(all.reduce((a, l) => a + lengthOf(l.p), 0) / 4000), 'metres, up to', Math.max(...all.map(l => l.deep)), 'lines from the first dot, box in mm', first.map(v => Math.round(v / 4)).join(' '));
