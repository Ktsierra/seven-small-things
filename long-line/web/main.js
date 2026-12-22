import { Online, Solo, Pen, SPEC, CHUNK } from './line.js';

const $ = id => document.getElementById(id), body = document.body;
const cv = $('paper'), g = cv.getContext('2d'), INK = '#15131f', WHITE = '#fffdf7';
const GROUNDS = ['#ffc933', '#ff8a5c', '#ff9fc2', '#b9a1ff', '#69b4ff', '#62dba9'], BAND = 3600;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, framed = self !== top;
const IDEAS = ['a whale', 'your street', 'a very long cat', 'the sea', 'a teapot', 'someone waving', 'a snail in a hurry', 'your name', 'a rollercoaster', 'the last thing you ate', 'a bird', 'a city at night', 'spaghetti', 'a face', 'a mountain with a secret', 'an umbrella', 'a dinosaur', 'your handwriting, but huge', 'a bicycle', 'a cup of coffee', 'a ghost', 'a shoe', 'a wave', 'a castle', 'a word that rhymes with line', 'a dog on a lead', 'a cactus', 'the way home', 'a heart, badly', 'nothing in particular'];

// ---------------------------------------------------------------- the line, as we know it
const chunks = new Map(), loading = new Set(); let met = false, era = 0;      // era: answers to questions from before a change don't count
let count = 0, end = { x: 0, y: 500 }, length = 0, pages = [], live = null, busy = false, here = 1, waiting = 0, source = null;
let mine = new Set(); const KEY = 'long-line-mine'; try { mine = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch {}

function prepare(c) { // positions and shapes for drawing
  let { x, y } = c.start; c.x0 = x; c.x1 = x;
  for (const b of c.bits) { b.x = x; b.y = y; b.lo = x; b.hi = x; for (let i = 0; i < b.p.length; i += 2) { x += b.p[i]; y += b.p[i + 1]; b.lo = Math.min(b.lo, x); b.hi = Math.max(b.hi, x); } c.x0 = Math.min(c.x0, b.lo); c.x1 = Math.max(c.x1, b.hi); }
  c.end = { x, y }; c.all = null; return c;
}
async function need(k) {
  if (k < 0 || k * CHUNK >= count || chunks.has(k) || loading.has(k)) return; loading.add(k);
  const was = era; try { const c = await source.chunk(k); if (c && was === era) chunks.set(k, prepare(c)); } catch {} finally { setTimeout(() => loading.delete(k), chunks.has(k) ? 0 : 1500); }
}
const chunkAt = x => { let lo = 0, hi = pages.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (pages[m] <= x) lo = m; else hi = m - 1; } return Math.max(0, lo); };
const bitOf = n => chunks.get(Math.floor((n - 1) / CHUNK))?.bits[(n - 1) % CHUNK];

function hear(m) {
  switch (m.t) {
    case 'hi': {
      if (m.count !== count) source.pages().then(p => { pages = p; }).catch(() => {});
      // anything may have changed while we were away. Asking again is cheap, the server says “same as before”
      if (met || m.count !== count) { chunks.clear(); era++; } met = true;
      count = m.count; end = m.end; length = m.length; here = m.here; waiting = m.waiting; busy = !!m.busy; live = m.live ? { x: end.x, y: end.y, p: [...m.live], at: walk(end, m.live) } : null;
      need(Math.floor((count - 1) / CHUNK)); if (state === 'loading' || state === 'lost') set('idle'); if (wants) { wants = false; ask(); } break;
    }
    case 'here': here = m.here; waiting = m.waiting; break;
    case 'turn': busy = true; live = { x: end.x, y: end.y, p: [], at: { ...end } }; break;
    case 'pts': if (!live) live = { x: end.x, y: end.y, p: [], at: { ...end } }; live.p.push(...m.p); live.at = walk(live.at, m.p); break;
    case 'skip': busy = false; live = null; if (state === 'yours' || state === 'drawing') { pen = null; set('missed'); } break;
    case 'end': {
      const p = live?.p || [], k = Math.floor((m.n - 1) / CHUNK); let c = chunks.get(k);
      if (m.n === count + 1) { if ((m.n - 1) % CHUNK === 0) { c = prepare({ start: { ...end }, bits: [] }); chunks.set(k, c); pages[k] = end.x; } if (c && c.bits.length === (m.n - 1) % CHUNK) { c.bits.push({ n: m.n, at: m.at, p }); prepare(c); } else chunks.delete(k); }
      count = m.n; end = live ? live.at : end; length = m.length; live = null; busy = false; if (!live && !p.length) chunks.delete(k); break;
    }
    case 'yours': mine.add(m.n); try { localStorage.setItem(KEY, JSON.stringify([...mine].slice(-500))); } catch {} pen = null; lastMine = m.n; set('proud'); break;
    case 'place': place = m.place; if (state !== 'yours' && state !== 'drawing') set('waiting'); break;
    case 'go': pen = new Pen(end); sent = 0; clock = { wait: m.wait, draw: m.draw, from: performance.now() }; replay = null; follow = true; vel = 0; drag = null; $('track').onpointermove = null; hover = null; $('tag').hidden = true; set('yours'); chime(); break;
    case 'fixed': era++; chunks.delete(Math.floor((m.n - 1) / CHUNK)); break;
    case 'lost': busy = false; live = null; pen = null; set('lost'); break;
  }
  stats();
}
const walk = (a, p) => { let { x, y } = a; for (let i = 0; i < p.length; i += 2) { x += p[i]; y += p[i + 1]; } return { x, y }; };

// ---------------------------------------------------------------- the view
let W = 1, H = 1, D = 1, cam = 0, vel = 0, follow = true, zoom = 1, replay = null, hover = null;
function resize() { W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1); cv.width = W * D; cv.height = H * D; }
const narrow = () => W <= 760;
const base = () => Math.min(((H - (narrow() ? 350 : 300)) / 880), 0.95);
const drawingNow = () => state === 'yours' || state === 'drawing';
const wantZoom = () => (drawingNow() ? Math.min(base() * 1.25, (W * 0.84) / (SPEC.ink + 120)) : base());
const midY = () => (narrow() ? 210 + (H - 400) / 2 : 172 + (H - 340) / 2);
const X = x => (x - cam) * zoom + W / 2, Y = y => (y - 500) * zoom + midY();
const toWorld = (px, py) => ({ x: (px - W / 2) / zoom + cam, y: (py - midY()) / zoom + 500 });

function stroke(path, col, w) { g.strokeStyle = col; g.lineWidth = w; g.stroke(path); }
function trace(path, x, y, p, upto = p.length) { path.moveTo(x, y); for (let i = 0; i < upto; i += 2) { x += p[i]; y += p[i + 1]; path.lineTo(x, y); } return { x, y }; }
const tipOf = () => (pen && pen.steps.length ? pen.at : live ? live.at : end);

function draw() {
  const x0 = toWorld(0, 0).x, x1 = toWorld(W, 0).x;
  g.setTransform(D, 0, 0, D, 0, 0);
  for (let b = Math.floor(x0 / BAND); b <= Math.floor(x1 / BAND); b++) { const a = X(b * BAND); g.fillStyle = GROUNDS[((b % GROUNDS.length) + GROUNDS.length) % GROUNDS.length]; g.beginPath(); g.moveTo(a - 60, 0); g.lineTo(X((b + 1) * BAND) + 80, 0); g.lineTo(X((b + 1) * BAND) + 80, H); g.lineTo(a + 60, H); g.fill(); if (b <= 0 && a > -70) { g.fillStyle = WHITE; g.fillRect(-2, 0, Math.max(0, a - 58), H); g.beginPath(); g.moveTo(a - 61, 0); g.lineTo(a - 60, 0); g.lineTo(a + 60, H); g.lineTo(a - 61, H); g.fill(); } }
  // a mark every ten centimetres, a number every metre
  g.fillStyle = INK; g.textAlign = 'center'; g.font = '600 17px "Fredoka", Arial, sans-serif'; const ry = H - (narrow() ? 252 : 238);
  for (let m = Math.max(0, Math.ceil(x0 / 1000)); m * 1000 < x1; m++) { const big = m % 10 === 0; g.fillRect(X(m * 1000) - 1.5, ry, 3, big ? 16 : 8); if (big) g.fillText(m ? `${m / 10} m` : 'It starts here', X(m * 1000) + (m ? 0 : 60), ry - 10); }

  g.setTransform(D * zoom, 0, 0, D * zoom, D * (W / 2 - cam * zoom), D * (midY() - 500 * zoom)); g.lineCap = g.lineJoin = 'round';
  const w = 13, stop = replay ? replay.n : Infinity, own = new Path2D(), other = new Path2D(); let any = false;
  const k0 = chunkAt(x0 - 900), k1 = Math.min(Math.floor((count - 1) / CHUNK), chunkAt(x1 + 200));
  for (let k = k0; k <= k1; k++) { const c = chunks.get(k); if (!c) { need(k); continue; } for (const b of c.bits) { if (b.n >= stop || b.hi < x0 - 30 || b.lo > x1 + 30) continue; if (mine.has(b.n) || b === hover) { trace(own, b.x, b.y, b.p); any = true; } else trace(other, b.x, b.y, b.p); } }
  need(k0 - 1); need(k1 + 1);
  stroke(other, INK, w); if (any) { stroke(own, INK, w + 13); stroke(own, WHITE, w); }
  let tip = null;
  if (replay) { const b = bitOf(replay.n); if (b) { const p = new Path2D(); tip = trace(p, b.x, b.y, b.p, replay.i); stroke(p, INK, w); } }
  else {
    if (pen && pen.steps.length) { const p = new Path2D(); trace(p, pen.start.x, pen.start.y, pen.steps); stroke(p, INK, w + 13); stroke(p, WHITE, w); }
    else if (live && live.p.length) { const p = new Path2D(); trace(p, live.x, live.y, live.p); stroke(p, INK, w); }
    tip = tipOf();
  }
  g.setTransform(D, 0, 0, D, 0, 0);
  if (tip) { const px = X(tip.x), py = Y(tip.y); if (state === 'yours') target(px, py); else if (busy || replay || pen) marker(px, py); else { g.fillStyle = INK; g.beginPath(); g.arc(px, py, 11 + (calm ? 0 : Math.sin(performance.now() / 380) * 2.5), 0, 7); g.fill(); } }
}
function target(x, y) { const t = calm ? 0.5 : (performance.now() / 900) % 1; g.strokeStyle = INK; g.globalAlpha = 1 - t; g.lineWidth = 5; g.beginPath(); g.arc(x, y, 16 + t * 44, 0, 7); g.stroke(); g.globalAlpha = 1; g.fillStyle = WHITE; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill(); g.lineWidth = 6; g.stroke(); }
function marker(x, y) { g.save(); g.translate(x, y); g.rotate(0.62); g.fillStyle = INK; g.beginPath(); g.moveTo(-5, -6); g.lineTo(0, 3); g.lineTo(5, -6); g.lineTo(9, -26); g.lineTo(-9, -26); g.fill(); g.fillStyle = WHITE; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.roundRect(-14, -112, 28, 88, 7); g.fill(); g.stroke(); g.fillStyle = INK; g.fillRect(-14, -58, 28, 13); g.beginPath(); g.roundRect(-10, -128, 20, 18, [6, 6, 0, 0]); g.fill(); g.restore(); }

let last = 0;
function frame(t) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
  if (replay) {
    replay.speed = Math.min(6000, replay.speed * (1 + dt * 0.05)); let left = dt * replay.speed;    // gets into its stride
    while (left > 0) { const b = bitOf(replay.n); if (!b) { if (replay.n > count) { replay = null; follow = true; buttons(); } else need(Math.floor((replay.n - 1) / CHUNK)); break; } const d = Math.hypot(b.p[replay.i], b.p[replay.i + 1]) - replay.part; if (d <= left) { left -= d; replay.part = 0; replay.i += 2; if (replay.i >= b.p.length) { replay.n++; replay.i = 0; } } else { replay.part += left; left = 0; } }
    const b = replay && bitOf(replay.n); if (b) { const p = walk(b, b.p.slice(0, replay.i)); replay.x = p.x; cam += (p.x + W * 0.12 / zoom - cam) * Math.min(1, dt * 2.4); }
  } else if (follow) { const tip = drawingNow() ? pen.start : tipOf(); const want = drawingNow() ? tip.x + (W * 0.5 - W * (narrow() ? 0.14 : 0.27)) / zoom : tip.x - W * (narrow() ? 0.2 : 0.16) / zoom; cam += (want - cam) * (calm ? 1 : Math.min(1, dt * 4)); }
  else if (Math.abs(vel) > 1) { cam += vel * dt; vel *= Math.exp(-dt * 3); }
  cam = Math.max(W * 0.3 / zoom, Math.min(end.x + W * 0.35 / zoom, cam)); zoom += (wantZoom() - zoom) * (calm ? 1 : Math.min(1, dt * 5));
  if (drawingNow()) { const now = performance.now(), whole = state === 'yours' ? clock.wait : clock.draw, l = Math.max(0, 1 - (now - clock.from) / whole); $('time').style.transform = `scaleX(${l})`; $('time').classList.toggle('low', l < 0.3); const i = pen.ink / SPEC.ink; $('ink').style.transform = `scaleX(${i})`; $('ink').classList.toggle('low', i < 0.2); if (now - lastSend > 45) flush(); if (state === 'drawing' && l === 0) finish(); }
  const span = Math.max(1, end.x), f = Math.max(0, Math.min(1, cam / span)); $('thumb').style.left = f * 100 + '%'; $('track').setAttribute('aria-valuenow', Math.round(f * 100));
  draw();
}

// ---------------------------------------------------------------- hands
let wants = false; // asked for a turn before the connection was ready
function ask() { if (source.say({ t: 'join' }) === false) wants = true; }
let pen = null, sent = 0, lastSend = 0, clock = {}, drag = null, place = 0, lastMine = 0;
function flush() { if (!pen || sent >= pen.steps.length) return; source.say({ t: 'pts', p: pen.steps.slice(sent, sent + 200) }); sent = Math.min(pen.steps.length, sent + 200); lastSend = performance.now(); }
function finish() { if (!pen) return; while (pen && sent < pen.steps.length) flush(); if (pen) source.say({ t: 'done' }); if (pen) pen.ink = 0; }
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  if (state === 'yours') {
    const dx = e.clientX - X(end.x), dy = e.clientY - Y(end.y);
    if (Math.hypot(dx, dy) > (e.pointerType === 'mouse' ? 46 : 70)) { $('word').textContent = 'Start on the white dot, where the line stops.'; return; }
    pen.grab = { x: dx / zoom, y: dy / zoom }; clock.from = performance.now(); set('drawing'); drag = { id: e.pointerId, pen: true }; const w = toWorld(e.clientX, e.clientY); pen.to(w.x - pen.grab.x + 1, w.y - pen.grab.y); flush(); return;
  }
  if (state === 'drawing') return;
  drag = { id: e.pointerId, x: e.clientX, cam, moved: 0, t: performance.now() }; vel = 0; body.dataset.state = 'drag';
});
cv.addEventListener('pointermove', e => {
  if (!drag) { if (e.pointerType === 'mouse') point(e); return; } if (drag.id !== e.pointerId) return;
  if (drag.pen) { if (!pen) return; for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const w = toWorld(q.clientX, q.clientY), nx = w.x - pen.grab.x, ny = w.y - pen.grab.y; if (Math.hypot(nx - pen.at.x, ny - pen.at.y) >= 5) pen.to(nx, ny); } if (pen.ink <= 0) finish(); return; }
  const dx = e.clientX - drag.x; drag.moved = Math.max(drag.moved, Math.abs(dx)); if (drag.moved > 4) { const now = performance.now(), was = cam; if (follow || replay) { follow = false; replay = null; buttons(); } cam = drag.cam - dx / zoom; vel = vel * 0.6 + ((cam - was) / Math.max(1, now - drag.t)) * 1000 * 0.4; drag.t = now; }
});
const up = e => { if (!drag || drag.id !== e.pointerId) return; if (drag.pen) finish(); else { if (performance.now() - drag.t > 90) vel = 0; if (drag.moved <= 4) point(e); body.dataset.state = state; } drag = null; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { e.preventDefault(); if (drawingNow()) return; follow = false; replay = null; vel = 0; cam += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / zoom; buttons(); }, { passive: false });
addEventListener('keydown', e => { if (e.target.closest?.('button') || drawingNow()) return; const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { follow = false; replay = null; vel = s * 2600; buttons(); } if (e.key === 'Home') $('first').click(); if (e.key === 'End') $('live').click(); });

const ago = at => { const s = Date.now() / 1000 - at; return s < 90 ? 'just now' : s < 5400 ? `${Math.round(s / 60)} minutes ago` : s < 129600 ? `${Math.round(s / 3600)} hours ago` : `${Math.round(s / 86400)} days ago`; };
function point(e) {
  hover = null; if (!drawingNow() && !replay) { const w = toWorld(e.clientX, e.clientY); let best = 34 / zoom; for (const k of [chunkAt(w.x) - 1, chunkAt(w.x), chunkAt(w.x) + 1]) for (const b of chunks.get(k)?.bits || []) { if (w.x < b.lo - 40 || w.x > b.hi + 40) continue; let { x, y } = b; for (let i = 0; i < b.p.length; i += 2) { x += b.p[i]; y += b.p[i + 1]; const d = Math.hypot(x - w.x, y - w.y); if (d < best) { best = d; hover = b; } } } }
  const t = $('tag'); t.hidden = !hover; if (hover) { t.textContent = `${mine.has(hover.n) ? 'Your bit, number' : 'Bit'} ${hover.n.toLocaleString('en')}, ${ago(hover.at)}`; t.style.left = Math.max(110, Math.min(W - 110, e.clientX)) + 'px'; t.style.top = e.clientY - 22 + 'px'; }
}
cv.addEventListener('pointerleave', () => { hover = null; $('tag').hidden = true; });
const slide = e => { const r = $('track').getBoundingClientRect(); follow = false; replay = null; vel = 0; cam = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * end.x; buttons(); };
$('track').addEventListener('pointerdown', e => { if (drawingNow()) return; $('track').setPointerCapture(e.pointerId); slide(e); $('track').onpointermove = slide; });
$('track').addEventListener('pointerup', () => { $('track').onpointermove = null; }); $('track').addEventListener('pointercancel', () => { $('track').onpointermove = null; });

// ---------------------------------------------------------------- words and buttons
let state = 'loading';
const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const idea = IDEAS[Math.floor(Date.now() / 864e5) % IDEAS.length];
const metres = u => (u / 10000 < 100 ? (u / 10000).toFixed(1) : Math.round(u / 10000).toLocaleString('en'));
function stats() { const lines = `${metres(length)} metres long, in ${count.toLocaleString('en')} bit${count === 1 ? '' : 's'}.`; $('stats').textContent = source?.solo ? `${lines} This copy has no server, so the line is yours alone.` : `${lines} ${here === 1 ? 'Only you are here.' : `${here.toLocaleString('en')} people are watching.`}`; }
function buttons() { $('live').setAttribute('aria-pressed', follow && !replay); $('replay').setAttribute('aria-pressed', !!replay); $('replay').textContent = replay ? 'Stop' : 'Watch it being drawn'; $('mine').hidden = !mine.size; $('first').disabled = $('replay').disabled = $('live').disabled = $('mine').disabled = drawingNow(); }
function set(s) {
  state = s; body.dataset.state = s; const act = $('act'), a = $('also'), b = $('also2'), show = (el, t, f) => { el.hidden = !t; if (t) { el.textContent = t; el.onclick = f; } };
  $('gauges').hidden = !drawingNow(); act.hidden = drawingNow(); act.disabled = s === 'loading' || s === 'lost'; show(a); show(b); document.title = s === 'yours' ? 'Your turn!' : 'The Long Line';
  const join = () => { place = 0; ask(); if (state !== 'yours') set('waiting'); };
  const W_ = { loading: '', idle: `You get ten seconds and a little ink. Today’s idea: ${idea}.`, waiting: place > 1 ? `You’re ${nth(place)} in the queue. Stay on this page.` : place ? 'You’re next. Get your hand ready.' : 'Joining the queue…', yours: 'Your turn! Press on the white dot and draw, without lifting.', drawing: '', proud: `That’s bit ${lastMine.toLocaleString('en')}, and it’s part of the line now.`, missed: 'Your turn passed by. You can queue again.', lost: 'Lost the connection. Trying again…' };
  $('word').textContent = W_[s]; act.textContent = s === 'waiting' ? 'Leave the queue' : s === 'proud' ? 'Draw another bit' : 'Draw the next bit'; act.onclick = s === 'waiting' ? () => { wants = false; source.say({ t: 'leave' }); set('idle'); } : join;
  if (s === 'proud') { if (canSave()) show(a, 'Save a picture', save); if (!framed && !source.solo) show(b, 'Copy a link to it', async () => { try { await navigator.clipboard.writeText(location.href.split('#')[0] + '#' + lastMine); $('word').textContent = 'Copied. The link opens at your bit.'; } catch { $('word').textContent = 'Copying is blocked here.'; } }); }
  buttons();
}
$('first').onclick = () => { follow = false; replay = null; vel = 0; cam = 0; buttons(); };
$('live').onclick = () => { follow = true; replay = null; buttons(); };
$('replay').onclick = () => { if (replay) { replay = null; follow = true; } else { const c = chunks.get(chunkAt(cam)), b = follow ? null : c?.bits.find(x => x.hi > toWorld(W * 0.2, 0).x); replay = { n: b ? b.n : 1, i: 0, part: 0, speed: 1500 }; if (!b) { cam = 0; need(0); } follow = false; } hover = null; $('tag').hidden = true; buttons(); };
let cycle = 0; $('mine').onclick = () => { const l = [...mine].filter(n => n <= count).sort((a, b) => b - a); if (l.length) goTo(l[cycle++ % l.length]); };
async function goTo(n) { follow = false; replay = null; vel = 0; const k = Math.floor((n - 1) / CHUNK); for (let i = 0; i < 40 && !bitOf(n); i++) { need(k); await new Promise(r => setTimeout(r, 60)); } const b = bitOf(n); if (b) { cam = (b.lo + b.hi) / 2; hover = b; setTimeout(() => { if (hover === b) hover = null; }, 2500); } buttons(); }

// ---------------------------------------------------------------- pictures and sounds
let saver = null; if (framed) window.claude?.use?.('downloads').then(d => { saver = d; if (state === 'proud') set('proud'); }).catch(() => {});
const canSave = () => !framed || !!saver;
function save() {
  const b = bitOf(lastMine); if (!b) return; const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const keep = [W, H, D, cam, zoom, follow]; const real = g.canvas; void real;
  // borrow the page's own renderer for one frame at the size of the picture
  cv.width = 1600; cv.height = 900; W = 1600; H = 900; D = 1; zoom = 0.72; cam = (b.lo + b.hi) / 2; const s = state; state = 'idle'; draw(); state = s;
  const o = c.getContext('2d'); o.drawImage(cv, 0, 0); o.fillStyle = INK; o.font = '700 74px "Fredoka", Arial, sans-serif'; o.fillText('The Long Line', 56, 104); o.font = '500 32px "Fredoka", Arial, sans-serif'; o.fillText(`I drew bit ${lastMine.toLocaleString('en')}. A stranger drew the one before it.`, 58, 152);
  [W, H, D, cam, zoom, follow] = keep; resize();
  c.toBlob(async blob => { const filename = `long-line-${lastMine}.png`; if (saver) { try { await saver.save({ filename, data: blob }); } catch {} return; } const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
}
let ac; addEventListener('pointerdown', () => { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {} });
function chime() { if (!ac) return; [659, 880].forEach((f, i) => { const t = ac.currentTime + i * 0.13, o = ac.createOscillator(), v = ac.createGain(); o.frequency.value = f; v.gain.setValueAtTime(0.16, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.5); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + 0.5); }); navigator.vibrate?.(80); }

// ---------------------------------------------------------------- begin
addEventListener('resize', resize); resize(); zoom = base();
(async () => {
  let now; source = new Online(hear); try { if (framed) throw 0; now = await source.open(); } catch { source = new Solo(hear); now = await source.open(); }
  ({ count, end, length, pages } = now); cam = end.x; await need(Math.floor((count - 1) / CHUNK)); stats(); set('idle');
  const n = +location.hash.slice(1); if (n >= 1 && n <= count) goTo(n); requestAnimationFrame(frame);
})();
window.longLine = { get state() { return state; }, get count() { return count; }, get end() { return end; }, X, Y, get zoom() { return zoom; }, goTo };
