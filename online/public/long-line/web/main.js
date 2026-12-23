import { INK, LEAST, LEVELS, LIMIT, METRE, Pen, SHORTEST, UNDO, WIDTH, boxOf, filled, fromAfar, levelFor, touches } from './rules.js';
import { flat, trace } from './curve.js';
import { drawPaper } from './paper.js';
import { Ink, Paper, pathOf, thick } from './paint.js';
import { Store, curveOf, spot } from './store.js';
import { Online, Solo, now } from './source.js';

const $ = id => document.getElementById(id), body = document.body, cv = $('paper'), g = cv.getContext('2d', { alpha: false });
const BLACK = '#15131f', WHITE = '#fffdf7', NEAREST = 0.6, DRAWABLE = LEVELS[0].from;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, framed = self !== top, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const keep = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };

// ---------------------------------------------------------------- the sheet, as far as we know it
const store = new Store(), paint = new Ink(store), paper = new Paper(); let filling = store;     // after a lost connection the sheet is collected anew, and swapped in when it's here
let source = null, online = false, sums = { lines: 0, length: 0, people: 1, box: [0, 0, 0, 0] }, ready = false, owner = false, reported = [], full = 0, missed = 0;
const lives = new Map(); let pens = [], pensAt = 0, last = null;                // lines being drawn by others; the pens we only hear about; your own last line
let dirty = true, W = 1, H = 1, D = 1;
const cam = { x: 0, y: 0, z: 0.1 }, X = x => (x - cam.x) * cam.z + W / 2, Y = y => (y - cam.y) * cam.z + H / 2, atX = px => (px - W / 2) / cam.z + cam.x, atY = py => (py - H / 2) / cam.z + cam.y;
const boxAt = ({ x, y, z }, m = 0) => [x - W / z * (0.5 + m), y - H / z * (0.5 + m), x + W / z * (0.5 + m), y + H / z * (0.5 + m)];
/** Far enough to see the whole sheet with some paper around it. Further out there is nothing to see. */
const furthest = () => { const b = sums.box; return clamp(Math.min(W / (b[2] - b[0] + 4000), H / (b[3] - b[1] + 4000)) / 2.1, 0.002, 0.03); };
const usual = () => clamp(Math.sqrt(W * H) / 8100, 0.088, 0.2);

function learn(line, level, into = store) {
  if (!into.add(line, level)) return; if (into !== store || line.gone) return; paint.stale(line.box); dirty = true;
}
function finished(line) { // a line that was just drawn: into the store at every level, and straight onto the paper
  if (store.levels[0].lines.has(line.id)) return; store.add(line, 0); for (const l of [1, 2]) { const far = fromAfar(line, l); if (far) store.add({ ...far, path: null, flat: null }, l); } const seen = paint.layer && store.levels[paint.layer.level].lines.get(line.id); if (seen) paint.add(seen); dirty = true;
}
function hear(m) {
  dirty = true;
  switch (m.t) {
    case 'hi': {
      const again = !!sums.lines; ready = true; missed = 0; Object.assign(sums, m); ink = { ink: m.ink ?? INK, at: performance.now() }; lives.clear(); pens = []; mine.clear(); full = 0; if (again) { filling = new Store(); if (last) last.fixed = true; }
      const key = keep.get('long-line-key'); if (online && key) source.say({ t: 'key', k: key }); looked = null; look(); desk(); break;
    }
    case 'lines': for (const l of m.lines) learn(l, m.level, filling); break;
    case 'seen':
      for (let i = 0; i < m.s.length; i += 2) filling.saw(m.l, m.s[i], m.s[i + 1], m.seq);
      if (filling !== store) { store.levels = filling.levels; filling = store; paint.stale([-1e12, -1e12, 1e12, 1e12]); } if (!invited) invited = findRoom(); break;
    case 'live': for (const l of m.list) { let v = lives.get(l.id); if (!l.from) { lives.set(l.id, v = { id: l.id, x: l.x, y: l.y, p: [], shown: v ? v.shown : 0 }); if (v.shown === 0 && l.p.length > 60) v.shown = 1e9; } if (!v || v.p.length / 2 < l.from) continue; v.p.length = l.from * 2; for (const s of l.p) v.p.push(s); v.flat = null; } break;
    case 'done': {
      if (m.ref) { const w = mine.get(m.ref); mine.delete(m.ref); if (w && m.ref === penRef && pen) stopPen(false); if (!pen) ink = { ink: m.ink, at: performance.now() }; last = { id: m.line.id, seq: m.line.seq, until: performance.now() + UNDO * 1000 }; keep.set('long-line-drew', '1'); drew = true; tap(); }
      lives.delete(m.line.id); finished(m.line); desk(); break;
    }
    case 'pens': pens = m.pens; pensAt = performance.now(); break;
    case 'now': Object.assign(sums, m); break;
    case 'ok': { const w = mine.get(m.r); if (w) w.id = m.id; break; }
    case 'no': mine.delete(m.r); if (pen && penRef === m.r) stopPen(false); if (m.why) tell({ full: 'The sheet has had enough ink for today. Tomorrow there’s more.', wait: 'Your pen needs a moment to fill up.', off: 'That spot isn’t on a line any more.' }[m.why] || m.why); if (m.why === 'full') full = performance.now() + 6e5; break;
    case 'gone': for (const id of m.ids) { const l = store.remove(id); if (l) paint.stale(l.box); lives.delete(id); if (picked?.id === id) pick(null); if (last?.id === id) last = null; } desk(); break;
    case 'built': if (last?.id === m.id) { last.fixed = true; desk(); } break;
    case 'home': walk(m.lines); break;
    case 'owner': owner = m.ok; $('owner').hidden = !m.ok; if (m.ok) source.say({ t: 'reports' }); else { keep.set('long-line-key', null); tell('That key doesn’t fit.'); } desk(); break;
    case 'reports': reported = m.list; showReports(); break;
    case 'said': tell(m.text); break;
    case 'lost': ready = false; missed++; lives.clear(); pens = []; mine.clear(); if (pen) stopPen(false); stats(); break;
  }
  stats();
}

// ---------------------------------------------------------------- asking for what is in view
let looked = null, lookedAt = 0;
function look(at = cam, force = false) {
  const t = performance.now(), level = levelFor(at.z), box = boxAt(at); if (!ready && online) return;
  if (looked && !force && looked.level === level && box[0] >= looked.box[0] && box[1] >= looked.box[1] && box[2] <= looked.box[2] && box[3] <= looked.box[3] && looked.box[2] - looked.box[0] < (box[2] - box[0]) * 3) return;
  if (!force && t - lookedAt < 220) return; lookedAt = t; const wide = boxAt(at, 0.22);
  if (source.look(wide, level, filling.squares(wide, level).map(([i, j]) => [i, j, filling.seen(level, i, j)]))) looked = { box: wide, level };
}

// ---------------------------------------------------------------- moving about
let vx = 0, vy = 0, flight = null, resting = 0;           // resting: since when the zoom hasn't changed
const steady = () => performance.now() - resting > 140;
function hold() { cam.z = clamp(cam.z, furthest(), NEAREST); cam.x = clamp(cam.x, -LIMIT, LIMIT); cam.y = clamp(cam.y, -LIMIT, LIMIT); dirty = true; }
function zoomAt(px, py, k) { const x = atX(px), y = atY(py), z = cam.z; cam.z = clamp(z * k, furthest(), NEAREST); if (cam.z !== z) resting = performance.now(); cam.x = x - (px - W / 2) / cam.z; cam.y = y - (py - H / 2) / cam.z; hold(); }
/** Flies like a bird would: up first if it's far, then down again (van Wijk and Nuij's path). */
function fly(x, y, z, { then, slow = 1 } = {}) {
  vx = vy = 0; z = clamp(z, furthest(), NEAREST); look({ x, y, z }, true); looked = null;
  if (calm) { Object.assign(cam, { x, y, z }); resting = performance.now() - 1000; hold(); flight = null; then?.(); return; }
  const from = { ...cam }, w0 = W / from.z, w1 = W / z, u = Math.hypot(x - from.x, y - from.y), R = 1.3; let S, at;
  if (u < w0 * 0.002) { S = Math.abs(Math.log(w1 / w0)) / R; at = s => [0, w0 * Math.exp((w1 < w0 ? -1 : 1) * R * s)]; }
  else { const b = i => (w1 * w1 - w0 * w0 + (i ? -1 : 1) * R ** 4 * u * u) / (2 * (i ? w1 : w0) * R * R * u), r = i => Math.log(Math.sqrt(b(i) ** 2 + 1) - b(i)), r0 = r(0); S = (r(1) - r0) / R; at = s => [w0 / (R * R) * (Math.cosh(r0) * Math.tanh(R * s + r0) - Math.sinh(r0)) / u, w0 * Math.cosh(r0) / Math.cosh(R * s + r0)]; }
  const time = clamp(S * 520, 260, 3600) * slow, t0 = performance.now();
  flight = t => { const k = clamp((t - t0) / time, 0, 1), e = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2, [f, w] = at(e * S); cam.x = from.x + (x - from.x) * f; cam.y = from.y + (y - from.y) * f; cam.z = W / w; resting = t; if (k === 1) { Object.assign(cam, { x, y, z }); resting = t - 1000; flight = null; hold(); then?.(); } hold(); };
}
function fit(box, room = 1.25) { const c = clear(), w = Math.max(3000, box[2] - box[0]), h = Math.max(3000, box[3] - box[1]), z = clamp(Math.min((c.r - c.l) / w, (c.b - c.t) / h) / room, furthest(), usual() * 1.4); return { x: (box[0] + box[2]) / 2 - ((c.l + c.r) / 2 - W / 2) / z, y: (box[1] + box[3]) / 2 - ((c.t + c.b) / 2 - H / 2) / z, z }; }
/** The part of the window that nothing covers. */
let covered = null; function clear() {
  if (covered && performance.now() - covered.at < 300) return covered; const r = id => (typeof id === 'string' ? document.querySelector(id) : id).getBoundingClientRect(), n = r('nav'), h = r('header'), d = r('#desk'), side = H < 480;
  return (covered = { at: performance.now(), l: 12, r: W - 12, t: Math.max(h.bottom, n.height ? n.bottom : 0) + (side ? 2 : 10), b: Math.max(H * 0.55, d.top - (side ? 2 : 10)) });
}

// ---------------------------------------------------------------- your pen
let ink = { ink: INK, at: 0 }, pen = null, penRef = 0, refs = Date.now() % 1e6, tail = null, sentAt = 0, sent = 0, nudged = true, drew = !!keep.get('long-line-drew'), invited = null;
const mine = new Map(), inkNow = () => pen ? pen.ink : filled(ink.ink, ink.at, performance.now());
function snap(px, py, touch) { if (cam.z < DRAWABLE) return null; const reach = (touch ? 30 : 15) / cam.z + WIDTH / 2 * (touch ? 0.4 : 1), x = atX(px), y = atY(py), dot = Math.hypot(x, y); let best = store.nearest(x, y, reach); if (dot < reach + 60 && (!best || dot < 90)) best = { x: 0, y: 0, d: dot, along: 0, line: { id: 0 } }; for (const v of [...mine.values(), ...lives.values()]) if (v.id) { const s = spot(v, x, y); if (s.d < reach && (!best || s.d < best.d)) best = { ...s, line: v }; } return best; }
function startPen(at, touch) {
  if (online && !ready) { tell('No connection yet. One moment.'); return false; } if (performance.now() < full) { tell('The sheet has had enough ink for today. Tomorrow there’s more.'); return false; }
  if (inkNow() < LEAST) { tell('Your pen needs a moment to fill up.'); return false; }
  const x = Math.round(at.x), y = Math.round(at.y); pen = new Pen(x, y, inkNow()); penRef = ++refs; sent = 0; nudged = true; tail = { x, y, px: X(x), py: Y(y), t: performance.now(), touch };
  mine.set(penRef, { x, y, p: pen.p }); source.start(penRef, at.line.id, x, y); pick(null); hinted = false; invited = null; body.classList.add('busy'); cv.classList.add('drawing'); return true;
}
/** The pen follows the pointer a moment behind, which takes the shaking out. */
function pull(px, py, dt) { const a = 1 - Math.exp(-Math.max(1, dt) / 17); tail.px = px; tail.py = py; tail.x += (atX(px) - tail.x) * a; tail.y += (atY(py) - tail.y) * a; if (Math.hypot(tail.x - pen.x, tail.y - pen.y) >= clamp(4.5 / cam.z, 12, 44)) mark(tail.x, tail.y); }
function mark(x, y) { if (pen.to(x, y)) { const w = mine.get(penRef); if (w) w.flat = null; dirty = true; } if (pen.dry) stopPen(); }
function flush(all) { if (!pen) return; const t = performance.now(); if (!all && t - sentAt < 88) return; if (pen.p.length > sent) { while (pen.p.length > sent) { source.steps(penRef, pen.p.slice(sent, sent + 160)); sent = Math.min(pen.p.length, sent + 160); } nudged = false; sentAt = t; } else if (!nudged && t - sentAt > 100) { source.steps(penRef, []); nudged = true; sentAt = t; } }
function stopPen(tellIt = true, drop = false) {
  const p = pen; if (!p) return; if (tellIt && !drop && !p.dry) p.to(atX(tail.px), atY(tail.py)); flush(true); pen = null; tail = null; body.classList.remove('busy'); cv.classList.remove('drawing'); gesture = null; kpen = false;
  const short = p.length < SHORTEST; ink = { ink: short ? p.ink + p.length : drop ? p.ink : Math.max(0, Math.min(p.ink, p.ink + p.length - LEAST)), at: performance.now() }; if (drop || short) mine.delete(penRef);
  if (tellIt) { if (drop || short) source.drop(penRef); else source.end(penRef); } dirty = true; desk();
}

// ---------------------------------------------------------------- hands
const hands = new Map(); let gesture = null, dot = null, pinch = null;     // dot: where a line would start
const cursor = () => { cv.classList.toggle('snapped', !!dot && !gesture); cv.classList.toggle('dragging', gesture?.kind === 'move'); };
cv.addEventListener('pointerdown', e => {
  if (e.button > 0) return; try { cv.setPointerCapture(e.pointerId); } catch {} const p = { x: e.clientX, y: e.clientY }; hands.set(e.pointerId, p); keysUsed = false; wakeSound();
  if (hands.size === 2) { if (pen) stopPen(true, pen.length * cam.z < 60); gesture = null; dot = null; const [a, b] = [...hands.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; flight = null; vx = vy = 0; return; }
  if (hands.size > 2 || pen) return; const watching = !!(film || home); if (watching) stopShow(); flight = null; vx = vy = 0;
  const touch = e.pointerType !== 'mouse'; dot = watching ? null : snap(p.x, p.y, touch); gesture = { kind: dot ? 'pen?' : 'move?', id: e.pointerId, x: p.x, y: p.y, t: e.timeStamp, touch, watching }; dirty = true; cursor();
});
cv.addEventListener('pointermove', e => {
  const p = hands.get(e.pointerId); dirty = true;
  if (!p) { if (e.pointerType === 'mouse' && !film && !home) { dot = snap(e.clientX, e.clientY, false); cursor(); } return; }
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (pinch && hands.size === 2) { const [a, b] = [...hands.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; cam.x -= (x - pinch.x) / cam.z; cam.y -= (y - pinch.y) / cam.z; zoomAt(x, y, d / pinch.d); pinch = { d, x, y }; return; }
  if (!gesture || gesture.id !== e.pointerId) return; const far = Math.hypot(p.x - gesture.x, p.y - gesture.y);
  if (gesture.kind === 'pen?' && far > (gesture.touch ? 7 : 4)) { if (startPen(dot, gesture.touch)) { gesture.kind = 'pen'; tail.t = gesture.t; } else gesture.kind = 'move'; dot = null; }
  if (gesture.kind === 'move?' && far > 4) gesture.kind = 'move';
  if (gesture.kind === 'pen' && pen) { const list = e.getCoalescedEvents?.() || []; for (const q of list.length ? list : [e]) { if (!pen) break; pull(q.clientX, q.clientY, Math.min(60, q.timeStamp - tail.t)); if (tail) tail.t = q.timeStamp; } }
  if (gesture?.kind === 'move') { cam.x -= dx / cam.z; cam.y -= dy / cam.z; const dt = Math.max(4, e.timeStamp - gesture.t); vx = vx * 0.6 - dx / dt * 400; vy = vy * 0.6 - dy / dt * 400; gesture.t = e.timeStamp; hold(); }
  cursor();
});
const lift = e => {
  if (!hands.delete(e.pointerId)) return; dirty = true; if (pinch) { pinch = null; for (const [id, p] of hands) gesture = { kind: 'move', id, x: p.x, y: p.y, t: e.timeStamp, touch: true }; return; }
  const was = gesture; if (!was || was.id !== e.pointerId) return; gesture = null; if (was.kind === 'pen') stopPen(); if (was.kind === 'move' && (e.timeStamp - was.t > 70 || calm)) vx = vy = 0;
  if ((was.kind === 'pen?' || was.kind === 'move?') && e.type === 'pointerup' && !was.watching) { const at = store.nearest(atX(was.x), atY(was.y), (was.touch ? 30 : 16) / cam.z + WIDTH / 2, levelFor(cam.z)); pick(at?.line || null); }
  dot = was.touch ? null : film || home ? null : snap(e.clientX, e.clientY, false); cursor();
};
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift); cv.addEventListener('pointerleave', () => { if (!gesture) { dot = null; dirty = true; } }); cv.addEventListener('contextmenu', e => e.preventDefault());
let pad = false, padAt = 0; const notch = d => Math.abs(d / 120 - Math.round(d / 120)) < 0.01;
cv.addEventListener('wheel', e => {
  e.preventDefault(); if (pen) return; if (film || home) stopShow(); flight = null; vx = vy = 0; const line = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1, t = performance.now();
  // a mouse wheel comes in big even steps straight up or down. Anything else is two fingers on a trackpad
  if (t - padAt > 350) pad = !e.ctrlKey && e.deltaMode === 0 && (e.deltaX !== 0 || (e.wheelDeltaY ? !notch(e.wheelDeltaY) && !notch(e.wheelDeltaY * devicePixelRatio) : Math.abs(e.deltaY) < 40)); padAt = t;
  if (pad && !e.ctrlKey) { cam.x += e.deltaX / cam.z; cam.y += e.deltaY / cam.z; hold(); } else zoomAt(e.clientX, e.clientY, Math.exp(-clamp(e.deltaY * line, -160, 160) * (e.ctrlKey && Math.abs(e.deltaY) < 40 ? 0.012 : 0.0022)));
  dot = snap(e.clientX, e.clientY, false); cursor();
}, { passive: false });
let squeeze = 1; for (const type of ['gesturestart', 'gesturechange']) cv.addEventListener(type, e => { e.preventDefault(); if (type === 'gesturestart') squeeze = 1; else if (!hands.size) { zoomAt(e.clientX, e.clientY, e.scale / squeeze); squeeze = e.scale; } }, { passive: false });

// ---------------------------------------------------------------- keys: the middle of the window is the pointer
const down = new Set(); let keysUsed = false, kpen = false, wentAt = 0; const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const middle = () => { const c = clear(); return [W / 2, clamp(H / 2, c.t + 20, c.b - 20)]; };
const called = l => { const n = nameOf(l); return n || `line ${l.seq?.toLocaleString('en')}`; };
function around() { const [mx, my] = middle(), s = snap(mx, my, true); if (s) return s.line.id ? `On ${called(s.line)}. Enter draws from here, Space tells you more.` : 'On the first dot. Enter draws from here.'; const r = 400 / cam.z, near = store.nearest(atX(mx), atY(my), r, levelFor(cam.z)); if (!near) return 'Empty paper.'; const dx = near.x - atX(mx), dy = near.y - atY(my); return `Empty paper. ${called(near.line)[0].toUpperCase() + called(near.line).slice(1)} is ${Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'to the right' : 'to the left') : dy > 0 ? 'below' : 'above'}.`; }
const read = text => { $('read').textContent = text; };
cv.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key; keysUsed = true; dirty = true; wakeSound();
  if (DIRS[k]) { e.preventDefault(); if (film || home) stopShow(); flight = null; down.add(k); wentAt = performance.now(); return; }
  if (k === '+' || k === '=') zoomAt(...middle(), 1.35); else if (k === '-' || k === '_') zoomAt(...middle(), 1 / 1.35);
  else if (k === 'h' || k === 'H' || k === 'Home') $('home').click();
  else if (k === 'Enter') { e.preventDefault(); if (e.repeat) return; if (pen) { stopPen(); read('Pen lifted.'); return; } const [mx, my] = middle(), s = snap(mx, my, true); if (!s) return read(cam.z < DRAWABLE ? 'Too far away to draw. Press plus to come closer.' : 'No line here to start on. ' + around()); if (startPen(s, true)) { kpen = true; read('Pen down. The arrow keys draw, Enter lifts the pen.'); } }
  else if (k === ' ') { e.preventDefault(); if (pen) return; const [mx, my] = middle(), at = store.nearest(atX(mx), atY(my), 60 / cam.z, levelFor(cam.z)); pick(at?.line || null); read(at ? $('word').textContent : around()); if (at) $('does').querySelector('button')?.focus(); }
});
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (pen) stopPen(true, true); else if (film || home) stopShow(); else if (!$('reports').hidden) showReports(false); else if (picked) { pick(null); cv.focus({ preventScroll: true }); } });
addEventListener('keyup', e => { if (down.delete(e.key) && !down.size && !pen) setTimeout(() => { if (!down.size && keysUsed) read(around()); }, 350); }); addEventListener('blur', () => { down.clear(); if (kpen) stopPen(); });
function keyMoves(dt) {
  if (!down.size) return; let x = 0, y = 0; for (const k of down) { x += DIRS[k][0]; y += DIRS[k][1]; } const l = Math.hypot(x, y); if (!l) return; const held = Math.min(1, (performance.now() - wentAt) / 500), v = (pen ? 170 : 330 + 500 * held) * dt / l;
  if (pen && kpen) { cam.x += x * v / cam.z; cam.y += y * v / cam.z; pull(tail.px, tail.py, dt * 1000); hold(); }    // the pen stays put and the paper moves under it else if (!pen) { cam.x += x * v / cam.z; cam.y += y * v / cam.z; hold(); }
}

// ---------------------------------------------------------------- words
const count = (n, one, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
const far = u => { const m = u / METRE; return m < 1000 ? count(Math.round(m), 'metre') : `${(m / 1000).toLocaleString('en', { maximumFractionDigits: 1 })} km`; };
const ago = at => { const s = now() - at; return s < 60 ? 'just now' : s < 5400 ? count(Math.round(s / 60), 'minute') + ' ago' : s < 129600 ? count(Math.round(s / 3600), 'hour') + ' ago' : count(Math.round(s / 86400), 'day') + ' ago'; };
let said = '', names = null; function nameOf(l) { if (l.at || !l.id) return ''; if (l.name) return l.name; if (!names) { names = new Map(); fetch(new URL('doodles.json', import.meta.url)).then(r => r.json()).then(d => { for (const [n, , x, y] of d.lines) if (n) names.set(x + ',' + y, n); if (picked) desk(); }).catch(() => {}); } return names.get(l.x + ',' + l.y) || ''; }
function stats() {
  const all = `${count(sums.lines, 'line')}, ${far(sums.length)}`, t = !source ? 'Unrolling the paper…' : !online ? (ready ? `Your own sheet, kept ${source.kept ? 'in this browser' : 'only until you close it'}.\n${all[0].toUpperCase()}${all.slice(1)}.` : 'Unrolling the paper…') : !ready ? (sums.lines ? 'Lost the connection. Trying again…' : missed > 1 ? 'The sheet is out of reach. Trying again…' : 'Unrolling the paper…') : `${sums.people === 1 ? 'Only you here' : count(sums.people, 'person', 'people') + ' here'}, ${all}.`;
  if (t !== said) { $('stats').textContent = said = t; body.style.setProperty('--head', document.querySelector('header').offsetHeight + 'px'); }
}
let note = null, hinted = !drew, picked = null, shown = '';
function tell(text) { note = { text, until: performance.now() + 4200 }; read(text); desk(); }
function pick(line) {
  if (line?.id === picked?.id) return; picked = line; if (line) hinted = false; dirty = true; desk(); if (!line) return;
  const c = clear(), over = Y((line.box || boxOf(line))[1]) - (c.b - 90); if (over > 0 && over < H) fly(cam.x, cam.y + (over + 60) / cam.z, cam.z);      // out from under the card
}
/** Fills the card above the ink: one sentence, and what you can do about it. Untouched if nothing changed, so focus stays. */
function desk() {
  let word = '', does = []; const t = performance.now();
  if (note && t < note.until) word = note.text;
  else if (film) { word = film.word; does = [['Stop', stopShow, 1], ...(film.whole ? [] : [['The whole sheet', () => watch(true)]])]; }
  else if (home) { word = home.word; does = home.done ? [['Back to where I was', goBack, 1], ['Stay here', stopShow]] : [['Stop', stopShow, 1]]; }
  else if (picked) {
    const l = picked, n = nameOf(l), yours = last?.id === l.id; word = `${n ? n[0].toUpperCase() + n.slice(1) + ', here from the start.' : l.at ? `${yours ? 'Your line,' : 'Line'} ${yours ? 'number ' : ''}${l.seq.toLocaleString('en')}, drawn ${ago(l.at)}.` : `Line ${l.seq.toLocaleString('en')}, here from the start.`}\n${l.deep === 1 ? 'It starts on the first dot.' : `${count(l.deep - 1, 'line')} away from the first dot.`}`;
    does = [['Follow it home', () => source.home ? source.home(l.id) : source.say({ t: 'home', id: l.id }), 1]];
    if (owner) does.push(['Erase this line', () => { source.say({ t: 'erase', id: l.id }); }], ...(l.at ? [['Erase everything from this person', () => { if (confirm('Erase everything this person has drawn? They won’t be able to draw until tomorrow.')) source.say({ t: 'person', id: l.id }); }]] : []));
    else if (online && !yours) does.push(['Report it', () => { source.say({ t: 'report', id: l.id }); }]); else if (!online && source.mine(l.id)) does.push(['Erase it', () => source.erase(l.id)]);
  }
  else if (last && !last.fixed && t < last.until) { word = `That’s line ${last.seq.toLocaleString('en')}.`; does = [['Undo', () => { online ? source.say({ t: 'undo', id: last.id }) : source.undo(last.id); }]]; }
  else if (hinted) word = cam.z < DRAWABLE ? 'Come closer to draw.' : 'Press on any line and draw.';
  const key = word + does.map(d => d[0]).join('|'); if (key === shown) return; shown = key; covered = null;
  $('card').hidden = !word; $('word').textContent = word; const row = $('does'), at = [...row.children].indexOf(document.activeElement), same = row.children.length === does.length && does.every((d, i) => row.children[i].textContent === d[0]);
  if (same) does.forEach((d, i) => { row.children[i].onclick = d[1]; });
  else { row.replaceChildren(...does.map(([text, f, main]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = f; if (main) b.className = 'main'; return b; })); if (at >= 0) (row.children[Math.min(at, does.length - 1)] || cv).focus({ preventScroll: true }); }
}
function showReports(open = !$('reports').hidden) {
  $('owner').textContent = `Reported lines (${reported.length})`; $('owner').setAttribute('aria-expanded', open); const box = $('reports'); box.hidden = !open; if (!open) return;
  const ul = document.createElement('ul'), make = (text, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = f; return b; };
  for (const r of reported) { const li = document.createElement('li'); li.append(`Line ${r.seq.toLocaleString('en')}, reported ${r.n === 1 ? 'once' : r.n + ' times'}`, document.createElement('br'), make('Fly there', () => { fly(r.x, r.y, usual() * 1.6, { then: () => setTimeout(() => pick(store.get(r.id)), 400) }); }), make('It’s fine', () => source.say({ t: 'fine', id: r.id }))); ul.append(li); }
  const p = document.createElement('p'); p.textContent = reported.length ? '' : 'Nobody has reported anything.'; box.replaceChildren(p, ul, make('Download the whole sheet', download));
}
async function download() {
  try { const r = await fetch(source.url + '/export', { headers: { authorization: 'Bearer ' + keep.get('long-line-key') } }); if (!r.ok) throw 0; const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'the-long-line.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); } catch { tell('The download didn’t work.'); }
}

// ---------------------------------------------------------------- a good place to begin
/** The emptiest spot not far from the middle, and the line next to it: that's where the first white dot sits. */
function findRoom() {
  if (drew || cam.z < DRAWABLE) return null; const c = clear(), lines = store.near(boxAt(cam, 0.1), 0), first = lines.filter(l => l.deep === 1), cx = (c.l + c.r) / 2, cy = (c.t + c.b) / 2; let best = null;
  for (let px = c.l + 60; px < c.r - 60; px += 24) for (let py = c.t + 40; py < c.b - 40; py += 24) {
    const x = atX(px), y = atY(py); let room = 260 / cam.z; for (const l of lines) if (touches(l.box, [x, y, x, y], room)) { const { X, Y } = curveOf(l); for (let i = 0; i < X.length; i += 2) room = Math.min(room, Math.hypot(X[i] - x, Y[i] - y)); }
    const score = Math.min(room * cam.z, 90) - Math.hypot((px - cx) / (c.r - c.l), (py - cy) / (c.b - c.t)) * 90; if (best && score <= best.score) continue;
    for (const l of first) { const at = spot(l, x, y); if (at.d < room * 1.3 && Math.hypot(at.x, at.y) > 900) { best = { score, x: at.x, y: at.y }; break; } }      // on one of the first lines, away from the pictures
  }
  return best && { x: best.x, y: best.y };
}

// ---------------------------------------------------------------- follow it home
let home = null, back = null;
/** Builds one long way out of a line and its parents: from its tip to where it starts, along the parent to where that starts, and so on. */
function walk(lines) {
  if (!lines.length) return; stopShow(); const X = [], Y = [], L = [], marks = []; let l = 0; const put = (x, y) => { if (X.length) l += Math.hypot(x - X.at(-1), y - Y.at(-1)); X.push(x); Y.push(y); L.push(l); };
  lines.forEach((line, i) => {
    line.level = 0; const f = curveOf(line), from = i ? spot(line, lines[i - 1].x, lines[i - 1].y).along : f.length; marks.push({ at: l, line, x: X.at(-1), y: Y.at(-1) });
    for (let k = f.X.length - 1; k >= 0; k--) if (f.L[k] <= from) put(f.X[k], f.Y[k]);
  });
  put(0, 0); const n = lines.length, box = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; back = { ...cam }; pick(null);
  home = { X, Y, L, marks, n, box, total: l, i: 0, lit: 0, head: 0, k: 0, t: 0, time: clamp(1.8 + n * 0.42 + l / 11000, 3.2, 17), fade: 0, path: new Path2D(), rings: [], word: '', done: false, zoom: clamp(cam.z, usual() * 0.9, usual() * 1.5), id: lines[0].id };
  home.path.moveTo(X[0], Y[0]); home.said = -1; body.classList.add('film'); if (calm) { const f = fit(box); fly(f.x, f.y, f.z); }
}
function stepHome(dt) {
  const h = home; h.fade = Math.min(1, h.fade + dt * 2.6); dirty = true; if (h.done) return;
  if (!h.k && !calm) { // first glide to the tip of the line
    const d = Math.hypot(h.X[0] - cam.x, h.Y[0] - cam.y) * cam.z; if (!h.ready) { h.ready = 1; if (d > 40 || Math.abs(cam.z / h.zoom - 1) > 0.05) fly(h.X[0], h.Y[0], h.zoom); } if (flight) { h.word = h.n === 1 ? 'Following it home…' : `${count(h.n, 'line')} to the first dot`; if (h.said !== 0) { h.said = 0; desk(); } return; }
  }
  h.t += dt; h.k = clamp(h.t / h.time, 1e-6, 1); const e = h.k < 0.5 ? 2 * h.k * h.k : 1 - 2 * (1 - h.k) ** 2, ease = h.k * 0.45 + e * 0.55; const before = h.head; h.head = ease * h.total;
  while (h.i + 1 < h.L.length && h.L[h.i + 1] <= h.head) { h.i++; h.path.lineTo(h.X[h.i], h.Y[h.i]); }
  const j = Math.min(h.i + 1, h.L.length - 1), f = j > h.i ? (h.head - h.L[h.i]) / (h.L[j] - h.L[h.i] || 1) : 0; h.hx = h.X[h.i] + (h.X[j] - h.X[h.i]) * f; h.hy = h.Y[h.i] + (h.Y[j] - h.Y[h.i]) * f;
  while (h.lit < h.n && h.marks[h.lit].at <= h.head) { const m = h.marks[h.lit++]; m.on = h.t; if (h.lit > 1) h.rings.push({ x: m.x, y: m.y, t: h.t, r: 260 }); pluck(h.lit, h.n); h.word = h.lit === h.n ? 'Nearly home…' : `${count(h.n - h.lit, 'more line')} to the first dot`; desk(); }
  if (!calm) { const v = (h.head - before) / Math.max(dt, 1e-3), z = clamp(Math.min(W, H) * 1.15 / Math.max(1, v), h.zoom * 0.45, h.zoom), a = 1 - Math.exp(-dt * 3.4); cam.z += (z - cam.z) * (1 - Math.exp(-dt * 1.4)); resting = performance.now(); cam.x += (h.hx - cam.x) * a; cam.y += (h.hy - cam.y) * a; hold(); }
  if (h.k === 1) { h.done = true; h.word = h.n === 1 ? `Home. ${far(h.total)}, straight from the first dot.` : `Home. ${count(h.n, 'line')} and ${far(h.total)} back to the first dot.`; for (let q = 0; q < 3; q++) h.rings.push({ x: 0, y: 0, t: h.t + q * 0.22, r: 900 }); chord(); read(h.word); desk(); const to = fit(h.box, 1.18); if (!calm) setTimeout(() => { if (home === h) fly(to.x, to.y, Math.min(to.z, h.zoom), { slow: 1.5 }); }, 900); h.until = performance.now() + 3000; }
}
function drawHome() {
  const h = home, w = thick(cam.z); if (h.done) h.t += frameTime; g.strokeStyle = BLACK; g.lineWidth = w; const box = boxAt(cam);
  for (let i = 0; i < h.lit; i++) { const m = h.marks[i]; if (m.line.p.length && touches(m.line.box ||= boxOf(m.line), box, 200)) { const age = h.t - m.on; g.lineWidth = w * (1 + (calm ? 0 : Math.max(0, 0.9 - age * 2.2))); g.stroke(pathOf(m.line)); } }
  const p = h.path; g.strokeStyle = BLACK; g.lineWidth = Math.max(w * 2.3, 9 / cam.z); g.stroke(p); g.strokeStyle = WHITE; g.lineWidth = Math.max(w * 1.15, 4.5 / cam.z); g.stroke(p);
  for (const r of h.rings) { const a = (h.t - r.t) / 0.9; if (a < 0 || a > 1 || calm) continue; g.globalAlpha = (1 - a) ** 1.5; g.strokeStyle = WHITE; g.lineWidth = 60 * (1 - a) + 14; g.beginPath(); g.arc(r.x, r.y, 70 + r.r * a, 0, 7); g.stroke(); g.globalAlpha = 1; }
  g.fillStyle = BLACK; g.beginPath(); g.arc(0, 0, Math.max(84, 5 / cam.z), 0, 7); g.fill(); if (h.done) { g.fillStyle = WHITE; g.beginPath(); g.arc(0, 0, Math.max(44, 2.5 / cam.z), 0, 7); g.fill(); } else if (h.hx !== undefined) knob(h.hx, h.hy, 11);
}
function goBack() { const b = back; stopShow(); if (b) fly(b.x, b.y, b.z); }

// ---------------------------------------------------------------- watch it grow
let film = null;
function watch(whole = false) {
  stopShow(); pick(null); hinted = false; body.classList.add('film'); film = { whole, word: 'Back to the first line…', wait: performance.now(), lines: null }; if (whole) { back = { ...cam }; const f = fit(sums.box, 1.08); fly(f.x, f.y, f.z); } desk(); dirty = true;
}
function rollFilm() {
  const f = film; if (flight || (!store.complete(boxAt(cam), levelFor(cam.z)) && performance.now() - f.wait < 6000)) { look(cam, performance.now() - lookedAt > 900); return; }
  const lines = f.lines = store.near(boxAt(cam), levelFor(cam.z), WIDTH).sort((a, b) => a.seq - b.seq), n = lines.length, T = clamp(4 + n * 0.05, 5, 22); let all = 0, at = 0; for (const l of lines) all += curveOf(l).length;
  const plan = new Map(), v = all / T || 1; for (const l of lines) { const len = l.flat.length, p = plan.get(l.from); let t = at / v; if (p) t = Math.max(t, p.t + p.d * clamp(spot(p.l, l.x, l.y).along / (p.l.flat.length || 1), 0, 1)); plan.set(l.id, l.plan = { l, t, d: clamp(len / v * 5, 0.35, 2.4), i: 0 }); at += len; }
  f.T = Math.max(0.1, ...lines.map(l => l.plan.t + l.plan.d)); f.t = -0.3; f.cv = document.createElement('canvas'); f.cv.width = cv.width; f.cv.height = cv.height; f.g = f.cv.getContext('2d'); f.g.setTransform(D * cam.z, 0, 0, D * cam.z, D * (W / 2 - cam.x * cam.z), D * (H / 2 - cam.y * cam.z)); f.g.lineCap = f.g.lineJoin = 'round'; f.g.strokeStyle = BLACK; f.g.lineWidth = thick(cam.z * D); paint.first(f.g, cam.z); f.from = 0; f.on = []; f.next = 0; lines.sort((a, b) => a.plan.t - b.plan.t); f.cam = { ...cam }; f.count = 0;
}
function stepFilm(dt) {
  const f = film; if (!f.lines) { rollFilm(); return; } f.t += dt; dirty = true; while (f.next < f.lines.length && f.lines[f.next].plan.t <= f.t) f.on.push(f.lines[f.next++]);
  f.g.beginPath(); f.on = f.on.filter(l => { const p = l.plan, c = l.flat, k = clamp((f.t - p.t) / p.d, 0, 1), to = c.length * (1 - (1 - k) ** 1.6); f.g.moveTo(c.X[p.i], c.Y[p.i]); while (p.i + 1 < c.X.length && c.L[p.i + 1] <= to + 1e-6) { p.i++; f.g.lineTo(c.X[p.i], c.Y[p.i]); } if (k === 1) { f.count++; return false; } return true; }); f.g.stroke();
  const n = f.lines.length, word = f.next < n || f.on.length ? `Line ${Math.max(1, f.next).toLocaleString('en')} of ${n.toLocaleString('en')}` : `${count(n, 'line')}, all from one dot.`; if (word !== f.word) { f.word = word; if (f.next < n || f.on.length) { $('word').textContent = word; shown = word + shown.slice(shown.indexOf('Stop')); } else { read(word); desk(); } }
  if (f.t > f.T + 2.6) stopShow();
}
function stopShow() { if (!film && !home) return; const f = home; film = null; home = null; body.classList.remove('film'); if (f) faded = f.fade; dirty = true; covered = null; desk(); }
let faded = 0;

// ---------------------------------------------------------------- small sounds, only on the way home
let ac = null; function wakeSound() { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch {} }
function tone(f, t, v, l) { const o = ac.createOscillator(), a = ac.createGain(); o.type = 'triangle'; o.frequency.value = f; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(v, t + 0.012); a.gain.exponentialRampToValueAtTime(0.0008, t + l); o.connect(a).connect(ac.destination); o.start(t); o.stop(t + l); }
const note5 = i => 196 * 2 ** ([0, 2, 4, 7, 9][((i % 5) + 5) % 5] / 12 + Math.floor(i / 5));
function pluck(i, n) { if (ac) tone(note5(Math.max(0, 14 - Math.min(14, n)) + i % 15), ac.currentTime, 0.07, 0.5); } function chord() { if (ac) [5, 7, 9, 10].forEach((i, k) => tone(note5(i), ac.currentTime + k * 0.07, 0.06, 1.5)); } function tap() { navigator.vibrate?.(12); }

// ---------------------------------------------------------------- drawing it all
const knob = (x, y, r) => { const u = 1 / cam.z; g.fillStyle = WHITE; g.strokeStyle = BLACK; g.lineWidth = 4.5 * u; g.beginPath(); g.arc(x, y, r * u, 0, 7); g.fill(); g.stroke(); };
/** A little marker, as big as a thumb, with its tip on the paper. */
function marker(x, y, id) { g.save(); g.translate(x, y); g.scale(0.42 / cam.z, 0.42 / cam.z); g.rotate(0.62); g.lineJoin = 'round'; g.fillStyle = BLACK; g.strokeStyle = WHITE; g.lineWidth = 9; const tip = new Path2D('M-5 -6L0 3L5 -6L10 -28L-10 -28Z'), tube = new Path2D('M-15 -28h30v-82a8 8 0 0 0 -8 -8h-14a8 8 0 0 0 -8 8z'); g.stroke(tip); g.stroke(tube); g.fill(tip); g.fillStyle = ['#ff5d73', '#ffc933', '#3f8cff', '#19b37d', '#8a63f2', '#ff8a3c'][Math.floor(id / 7) % 6]; g.strokeStyle = BLACK; g.lineWidth = 5; g.fill(tube); g.stroke(tube); g.restore(); }
function strokeLive(v) { const c = v.flat || (v.flat = flat(v)); g.beginPath(); g.moveTo(c.X[0], c.Y[0]); let i = 1; for (; i < c.X.length && c.L[i] <= v.shown; i++) g.lineTo(c.X[i], c.Y[i]); let x = c.X[i - 1], y = c.Y[i - 1]; if (i < c.X.length) { const k = (v.shown - c.L[i - 1]) / (c.L[i] - c.L[i - 1] || 1); x += (c.X[i] - x) * k; y += (c.Y[i] - y) * k; g.lineTo(x, y); } g.lineTo(x + 0.01, y); g.stroke(); v.tip = [x, y]; }

function draw(t) {
  const box = boxAt(cam), s = cam.z * D; g.setTransform(s, 0, 0, s, D * (W / 2 - cam.x * cam.z), D * (H / 2 - cam.y * cam.z)); if (cam.z > 0.02) drawPaper(g, box, 1 / s, cam.z); else paper.draw(g, cam, W, H, D, steady(), 5);
  if (film?.lines) { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(film.cv, 0, 0); g.setTransform(s, 0, 0, s, D * (W / 2 - cam.x * cam.z), D * (H / 2 - cam.y * cam.z)); g.lineCap = g.lineJoin = 'round'; if (film.lines.length < 3000) for (const l of film.on) knob(l.flat.X[l.plan.i], l.flat.Y[l.plan.i], 5); return; }
  const dim = home ? home.fade : faded; g.globalAlpha = film ? 0 : 1 - dim * 0.84; if (!film) paint.draw(g, cam, W, H, D, steady()); g.globalAlpha = 1;
  g.setTransform(s, 0, 0, s, D * (W / 2 - cam.x * cam.z), D * (H / 2 - cam.y * cam.z)); g.lineCap = g.lineJoin = 'round'; const w = thick(cam.z);
  if (home) { drawHome(); return; } if (film) return;
  if (picked) { const l = store.get(picked.id) || picked, p = pathOf(l); g.strokeStyle = BLACK; g.lineWidth = Math.max(w * 2.1, 9 / cam.z); g.stroke(p); g.strokeStyle = WHITE; g.lineWidth = Math.max(w * 1.05, 4 / cam.z); g.stroke(p); }
  g.strokeStyle = BLACK; g.lineWidth = w; for (const v of lives.values()) if (touches(v.box = boxOf(v), box, 100)) strokeLive(v);
  for (const [ref, v] of mine) { v.shown = Infinity; if (v.p.length) strokeLive(v); if (pen && ref === penRef) { g.beginPath(); g.moveTo(pen.x, pen.y); g.lineTo(tail.x, tail.y); g.stroke(); } }
  for (const v of lives.values()) if (v.tip && touches(v.box, box, 400)) marker(v.tip[0], v.tip[1], v.id);
  if (pen) marker(tail.x, tail.y, 7 * 5);
  else if (dot) knob(dot.x, dot.y, gesture?.touch ? 13 : 9);
  else if (keysUsed && document.activeElement === cv) { const [mx, my] = middle(), at = snap(mx, my, true); g.strokeStyle = BLACK; g.lineWidth = 4 / cam.z; g.beginPath(); g.arc(atX(mx), atY(my), 22 / cam.z, 0, 7); g.stroke(); if (at) knob(at.x, at.y, 9); }
  if (invited && !gesture && !dot && !pen && !picked && cam.z >= DRAWABLE) { const k = calm ? 0.4 : (t / 1100) % 1; g.strokeStyle = WHITE; g.globalAlpha = 1 - k; g.lineWidth = 8 / cam.z; g.beginPath(); g.arc(invited.x, invited.y, (14 + k * 40) / cam.z, 0, 7); g.stroke(); g.globalAlpha = 1; knob(invited.x, invited.y, 12); }
}

// ---------------------------------------------------------------- arrows to people who draw out of sight
let arrowsAt = 0; const pool = [];
function arrows(t) {
  if (t - arrowsAt < 160) return; arrowsAt = t; if (t - pensAt > 5000) pens = []; const c = clear(), cx = (c.l + c.r) / 2, cy = (c.t + c.b) / 2, m = 34, groups = new Map(), own = new Set([...mine.values()].map(v => v.id));
  if (!film && !home) for (const p of pens) { const px = X(p.x), py = Y(p.y); if (own.has(p.id) || (px > 0 && px < W && py > 0 && py < H)) continue; const k = Math.round(Math.atan2(py - cy, px - cx) / (Math.PI / 3)) % 6, d = Math.hypot(px - cx, py - cy), q = groups.get(k); if (!q) groups.set(k, { ...p, px, py, d, n: 1 }); else { q.n++; if (d < q.d) Object.assign(q, { ...p, px, py, d }); } }
  const list = []; for (const p of [...groups.values()].sort((a, b) => a.d - b.d)) { // on the edge of the free part of the window, and never on top of each other
    const dx = p.px - cx, dy = p.py - cy, k = Math.min((c.r - c.l - 2 * m) / 2 / Math.max(1, Math.abs(dx)), (c.b - c.t - 2 * m) / 2 / Math.max(1, Math.abs(dy))); Object.assign(p, { ex: cx + dx * k, ey: cy + dy * k, turn: Math.atan2(dy, dx) });
    const same = list.find(q => Math.hypot(q.ex - p.ex, q.ey - p.ey) < 78); if (same) same.n += p.n; else if (list.length < (W < 700 ? 3 : 5)) list.push(p);
  }
  while (pool.length < list.length) { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = '<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M4 15h20M15 5l10 10-10 10" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/></svg><b></b>'; $('arrows').append(b); pool.push(b); }
  pool.forEach((b, i) => {
    const p = list[i]; b.hidden = !p; if (!p) return;
    b.style.transform = `translate(${p.ex - 28}px, ${p.ey - 28}px)`; b.firstChild.style.transform = `rotate(${p.turn}rad)`; b.lastChild.textContent = p.n; b.lastChild.hidden = p.n < 2;
    b.setAttribute('aria-label', `${p.n === 1 ? 'Somebody is' : p.n + ' people are'} drawing ${far(Math.hypot(p.x - cam.x, p.y - cam.y))} away. Fly there`); b.onclick = () => { fly(p.x, p.y, clamp(cam.z, usual(), usual() * 1.5)); };
  });
}

// ---------------------------------------------------------------- the clockwork
let lastT = 0, frameTime = 0, deskAt = 0;
function frame(t) {
  requestAnimationFrame(frame); const dt = frameTime = Math.min(0.05, (t - lastT) / 1000 || 0.016); lastT = t;
  if (flight) flight(performance.now()); if (home) stepHome(dt); else if (faded > 0) { faded = Math.max(0, faded - dt * 3); dirty = true; } if (film) stepFilm(dt); keyMoves(dt);
  if (!gesture && !pinch && (Math.abs(vx) > 4 || Math.abs(vy) > 4)) { cam.x += vx * dt / cam.z; cam.y += vy * dt / cam.z; const k = Math.exp(-dt * 4.2); vx *= k; vy *= k; hold(); }
  if (pen) {
    const e = 34; let ex = 0, ey = 0; if (!kpen) { if (tail.px < e) ex = -1; else if (tail.px > W - e) ex = 1; if (tail.py < e) ey = -1; else if (tail.py > H - e) ey = 1; } if (ex || ey) { cam.x += ex * 420 * dt / cam.z; cam.y += ey * 420 * dt / cam.z; hold(); }     // at the edge the paper comes along
    if (performance.now() - tail.t > 24 || ex || ey) pull(tail.px, tail.py, dt * 1000); flush(); dirty = true;
  }
  for (const v of lives.values()) { const c = v.flat || (v.flat = flat(v)); v.shown = Math.min(v.shown, c.length); if (v.shown < c.length) { v.shown = Math.min(c.length, v.shown + (c.length - v.shown) * (1 - Math.exp(-dt * 11)) + 260 * dt); dirty = true; } }
  if (invited && !calm && !home && !film) dirty = true; if (!steady() || paint.busy || (paper.busy && cam.z <= 0.02)) dirty = true;
  if (t - deskAt > 250) { deskAt = t; look(cam, looked && t - lookedAt > 1500 && !flight && !store.complete(boxAt(cam), levelFor(cam.z))); const full = inkNow() / INK; if (note && performance.now() > note.until) { note = null; desk(); } if (last && performance.now() > last.until) { last = null; desk(); } if (hinted) desk(); $('tank').setAttribute('aria-valuenow', Math.round(full * 100)); }
  const i = clamp(inkNow() / INK, 0, 1); if (Math.abs(i - level) > 0.001) { level = i; $('ink').style.transform = `scaleX(${i})`; $('tank').classList.toggle('low', i < 0.15); }
  if (dirty && W && H) { dirty = false; if (looked && (gesture || flight || vx || vy || down.size)) look(); draw(performance.now()); } arrows(performance.now());
}
let level = -1;
function resize() { W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * D); cv.height = Math.round(H * D); covered = null; dirty = true; if (film) stopShow(); body.style.setProperty('--head', document.querySelector('header').offsetHeight + 'px'); }
addEventListener('resize', () => { resize(); if (invited) invited = findRoom(); });

$('home').onclick = () => { stopShow(); pick(null); fly(0, 0, usual()); read('At the first dot.'); };
$('grow').onclick = () => watch();
$('in').onclick = () => { stopShow(); fly(cam.x, cam.y, cam.z * 1.6); }; $('out').onclick = () => { stopShow(); fly(cam.x, cam.y, cam.z / 1.6); };
$('link').hidden = framed; $('link').onclick = async () => { const url = location.href.split('#')[0] + `#${Math.round(cam.x)},${Math.round(cam.y)},${Math.round(cam.z * 1000) || 1}`; try { await navigator.clipboard.writeText(url); tell('Copied. The link opens right here.'); } catch { history.replaceState(null, '', url); tell('Copying is blocked here, but the address bar has the link now.'); } };
$('owner').onclick = () => showReports($('reports').hidden);
function readHash() {
  const key = /^#key=(.+)$/.exec(location.hash); if (key) { keep.set('long-line-key', decodeURIComponent(key[1])); history.replaceState(null, '', location.pathname + location.search); if (online && ready) source.say({ t: 'key', k: keep.get('long-line-key') }); return null; }
  const n = location.hash.slice(1).split(',').map(Number); return n.length === 3 && n.every(Number.isFinite) ? { x: clamp(n[0], -LIMIT, LIMIT), y: clamp(n[1], -LIMIT, LIMIT), z: clamp(n[2] / 1000, furthest(), NEAREST) } : null;
}
addEventListener('hashchange', () => { const to = readHash(); if (to) fly(to.x, to.y, to.z); });

// ---------------------------------------------------------------- begin
resize(); cam.z = usual(); Object.assign(cam, readHash() || {}); resting = -1e6; if (matchMedia('(pointer: fine)').matches) cv.focus({ preventScroll: true });
document.fonts?.load('600 20px Fredoka').then(() => { resize(); paint.stale([-1e12, -1e12, 1e12, 1e12]); }).catch(() => {});
const server = document.querySelector('meta[name=server]').content.trim(); online = !!server; source = online ? new Online(server, hear) : new Solo(hear); stats(); desk(); requestAnimationFrame(frame);
window.longLine = { cam, store, lives, fly, get sums() { return sums; }, get pens() { return pens; }, get ready() { return ready; }, get flying() { return !!flight; }, get film() { return film; }, get homing() { return home; }, get pen() { return pen; }, get last() { return last; }, X, Y, usual, source, pick, get level() { return paint.layer?.level; } };
