import { SHEET, REAR, FRONT, WHEEL_R, buildFrame } from './build.js';
import { Ride, DT } from './physics.js';
import { Scene, C, KITS, drawWheel, saddleShape, barsShape } from './scene.js';
import { SAMPLES } from './samples.js';
import { COURSES, PPM } from './stage.js';
import { WORLDS } from './worlds.js';
import { verdict } from './verdict.js';
import { drawPaper, drawDesign } from './paper.js';
import { SERVER, Line, boards, newRoom, player, post } from './online.js';
import { pack, unpack } from './share.js';
import { sound } from './sound.js';

const $ = id => document.getElementById(id);
const blank = () => ({ frame: [], chain: [], saddle: null, bars: null, pedals: null });
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const framed = window.self !== window.top;

let drawing = blank(), history = [], tool = 'frame', live = null, course = 'stage';
const best = (() => { try { return JSON.parse(localStorage.getItem('best')) || {}; } catch { return {}; } })();       // how far you've got, on this computer

// ---------------------------------------------------------------- drawing
const TOOLS = [
  ['frame', 'Frame', 'Draw each tube'],
  ['saddle', 'Saddle', 'Tap to place'],
  ['bars', 'Handlebars', 'Tap to place'],
  ['pedals', 'Pedals', 'Tap to place'],
  ['chain', 'Chain', 'Draw where it runs'],
];
const pad = $('pad'), pg = pad.getContext('2d');

for (const [id, name, how] of TOOLS) {
  const b = document.createElement('button');
  b.type = 'button'; b.id = 'tool-' + id;
  b.innerHTML = `<canvas width="116" height="96" aria-hidden="true"></canvas><span>${name}<small>${how}</small></span>`;
  b.onclick = () => choose(id);
  $('tools').append(b);
}
function icons() {
  for (const [id] of TOOLS) {
    const b = $('tool-' + id), cv = b.querySelector('canvas'), g = cv.getContext('2d'), on = tool === id;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 116, 96); g.lineCap = g.lineJoin = 'round';
    const line = on ? C.white : C.ink;
    if (id === 'frame') { g.strokeStyle = line; g.lineWidth = 15; g.beginPath(); g.moveTo(18, 74); g.lineTo(44, 24); g.lineTo(98, 24); g.lineTo(62, 74); g.closePath(); g.stroke(); g.strokeStyle = C.celeste; g.lineWidth = 8; g.stroke(); }
    if (id === 'chain') { g.strokeStyle = line; g.lineWidth = 6; g.setLineDash([9, 7]); g.beginPath(); g.moveTo(24, 34); g.lineTo(84, 24); g.arc(84, 48, 24, -1.6, 1.6); g.lineTo(24, 62); g.arc(24, 48, 14, 1.6, -1.6); g.stroke(); g.setLineDash([]); }
    if (id === 'saddle' || id === 'bars') { g.translate(id === 'bars' ? 42 : 54, 50); g.scale(1.4, 1.4); if (on) { g.shadowColor = C.white; g.shadowBlur = 5; } (id === 'saddle' ? saddleShape : barsShape)(g, 0, id === 'saddle' ? 4 : -4); g.shadowBlur = 0; }
    if (id === 'pedals') { g.translate(58, 48); g.strokeStyle = line; g.lineWidth = 9; g.beginPath(); g.moveTo(-26, -20); g.lineTo(26, 20); g.stroke(); g.fillStyle = C.red; g.fillRect(-42, -26, 32, 11); g.fillRect(10, 15, 32, 11); g.fillStyle = on ? C.ink : C.white; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, 13, 0, 7); g.fill(); g.stroke(); }
    b.setAttribute('aria-pressed', on);
  }
}
function choose(id) { tool = id; icons(); }

const spline = (g, s) => { g.beginPath(); g.moveTo(s[0].x, s[0].y); for (let i = 1; i < s.length - 1; i++) g.quadraticCurveTo(s[i].x, s[i].y, (s[i].x + s[i + 1].x) / 2, (s[i].y + s[i + 1].y) / 2); const e = s[s.length - 1]; g.lineTo(e.x, e.y); };

function paint(g = pg, d = drawing) {
  if (g === pg) {
    const r = pad.getBoundingClientRect(), k = Math.min(3, devicePixelRatio || 1);
    pad.width = r.width * k; pad.height = r.height * k;
    g.setTransform(pad.width / SHEET.w, 0, 0, pad.height / SHEET.h, 0, 0);
  }
  // ground line and which way is forward
  g.strokeStyle = C.pale; g.lineWidth = 3; g.beginPath(); g.moveTo(30, REAR.y + WHEEL_R + 3); g.lineTo(SHEET.w - 30, REAR.y + WHEEL_R + 3); g.stroke();
  g.fillStyle = '#c76a80'; g.textAlign = 'right'; g.font = '700 15px "Sofia Sans", Arial, sans-serif'; g.fillText('This way', SHEET.w - 66, 377);
  g.strokeStyle = '#c76a80'; g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(SHEET.w - 58, 372); g.lineTo(SHEET.w - 34, 372); g.moveTo(SHEET.w - 42, 365); g.lineTo(SHEET.w - 34, 372); g.lineTo(SHEET.w - 42, 379); g.stroke();
  drawWheel(g, REAR.x, REAR.y, 0.4); drawWheel(g, FRONT.x, FRONT.y, 1.4);

  const chain = live?.kind === 'chain' ? [...d.chain, live] : d.chain;
  const frame = live?.kind === 'frame' ? [...d.frame, live] : d.frame;
  g.strokeStyle = C.ink; g.lineWidth = 14; for (const s of frame) if (s.length > 1) { spline(g, s); g.stroke(); }
  g.strokeStyle = C.celeste; g.lineWidth = 8; for (const s of frame) if (s.length > 1) { spline(g, s); g.stroke(); }
  g.strokeStyle = C.ink; g.lineWidth = 4; g.setLineDash([6, 6]); for (const s of chain) if (s.length > 1) { spline(g, s); g.stroke(); } g.setLineDash([]);
  if (d.pedals) { const p = d.pedals; g.strokeStyle = C.ink; g.lineWidth = 6; g.beginPath(); g.moveTo(p.x - 20, p.y - 14); g.lineTo(p.x + 20, p.y + 14); g.stroke(); g.fillStyle = C.red; g.fillRect(p.x - 30, p.y - 18, 20, 7); g.fillRect(p.x + 10, p.y + 11, 20, 7); g.fillStyle = C.white; g.lineWidth = 4; g.beginPath(); g.arc(p.x, p.y, 12, 0, 7); g.fill(); g.stroke(); }
  if (d.saddle) saddleShape(g, d.saddle.x, d.saddle.y);
  if (d.bars) barsShape(g, d.bars.x, d.bars.y);
  $('undo').disabled = !history.length; $('clear').disabled = !drawing.frame.length && !drawing.chain.length && !drawing.saddle && !drawing.bars && !drawing.pedals; $('live').disabled = !drawing.frame.length;
}

const remember = () => { history.push(structuredClone(drawing)); if (history.length > 80) history.shift(); };
const at = e => { const r = pad.getBoundingClientRect(); return { x: Math.max(4, Math.min(SHEET.w - 4, ((e.clientX - r.left) / r.width) * SHEET.w)), y: Math.max(4, Math.min(SHEET.h - 4, ((e.clientY - r.top) / r.height) * SHEET.h)) }; };

pad.addEventListener('pointerdown', e => {
  if (live || e.button) return;
  e.preventDefault(); pad.setPointerCapture(e.pointerId);
  const p = at(e);
  if (tool === 'frame' || tool === 'chain') { live = [p]; live.id = e.pointerId; live.kind = tool; }
  else {
    remember(); drawing[tool] = p;
    const next = ['saddle', 'bars', 'pedals', 'chain'];
    const k = next.slice(next.indexOf(tool) + 1).find(t => t === 'chain' || !drawing[t]);
    choose(k);
  }
  paint();
});
pad.addEventListener('pointermove', e => {
  if (!live || live.id !== e.pointerId) return;
  for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
    const p = at(q), l = live[live.length - 1];
    if (Math.hypot(p.x - l.x, p.y - l.y) > 2.5) live.push(p);
  }
  paint();
});
const lift = e => {
  if (!live || live.id !== e.pointerId) return;
  if (live.length > 1) { const s = live.map(({ x, y }) => ({ x, y })), kind = live.kind; live = null; remember(); drawing[kind].push(s); }
  live = null; paint();
};
pad.addEventListener('pointerup', lift); pad.addEventListener('pointercancel', lift);

$('undo').onclick = () => { if (history.length) { drawing = history.pop(); paint(); } };
const HINT = $('hint').textContent;
function duel() { // what the dare looks like on the bench
  const b = $('duel'); b.hidden = !sent && !rival; b.textContent = rival ? 'Forget their bicycle' : 'Draw my own and race it';
  $('live').textContent = invited ? 'Join the race' : 'Race live';
  $('hint').textContent = invited ? `You’re invited to a race on ${COURSES[invited.course].name}. Draw your bicycle, then join it.` : rival ? `${rival.name ? rival.name + '’s bicycle' : 'Theirs'} will ride along as a ghost. Draw something better.` : sent ? 'Someone sent you this bicycle. Ride it, or fix it first.' : HINT;
}
$('duel').onclick = () => { if (rival) { rival = null; sent = null; duel(); return; } clean(); paint(); };
function clean() { if (sent && !rival) rival = { d: structuredClone(sent) };        // after trying theirs, a new one is an answer to it
  remember(); drawing = blank(); choose('frame'); duel(); if (location.hash) try { window.history.replaceState(null, '', location.pathname + location.search); } catch {} }
$('clear').onclick = () => { clean(); paint(); };
addEventListener('keydown', e => { if (document.body.dataset.view === 'draw' && (e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); $('undo').click(); } });
for (const [id, s] of Object.entries(SAMPLES)) {
  const b = document.createElement('button'); b.type = 'button'; b.id = 'sample-' + id; b.textContent = s.name;
  b.onclick = () => { remember(); drawing = structuredClone({ frame: s.frame, chain: s.chain, saddle: s.saddle, bars: s.bars, pedals: s.pedals }); paint(); };
  $('samples').append(b);
}

// ---------------------------------------------------------------- courses
/** The course as a stage profile, in its own colours. */
function profile(cv, id) {
  const K = COURSES[id], L = WORLDS[id], d = Math.min(2, devicePixelRatio || 1), w = 104, h = 44, g = cv.getContext('2d'); cv.width = w * d; cv.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = L.sky; g.fillRect(0, 0, w, h); if (L.sea) { g.fillStyle = L.sea; g.fillRect(0, h - 12, w, 12); }
  const hs = Array.from({ length: w + 1 }, (_, x) => -K.ground((x / w) * K.finish * PPM) / PPM), lo = Math.max(-3, Math.min(...hs)), hi = Math.max(...hs), k = Math.min(9, (h - 20) / Math.max(1, hi - lo)); g.beginPath(); g.moveTo(0, h); hs.forEach((m, x) => g.lineTo(x, h - 9 - (Math.max(lo, m) - lo) * k)); g.lineTo(w, h); g.fillStyle = L.body; g.fill(); g.beginPath(); hs.forEach((m, x) => g.lineTo(x, h - 9 - (Math.max(lo, m) - lo) * k)); g.strokeStyle = C.ink; g.lineWidth = 2.5; g.stroke();
}
const feat = r => (r.won ? `${r.time.toFixed(2)} s` : `${Math.floor(r.metres)} m`);
function pickers(box, pick) {
  for (const [id, K] of Object.entries(COURSES)) { const b = document.createElement('button'); b.type = 'button'; b.dataset.course = id; b.setAttribute('role', 'radio'); b.innerHTML = '<canvas aria-hidden="true"></canvas><span><b></b><small></small></span>'; b.querySelector('b').textContent = K.name; b.onclick = () => pick(id); box.append(b); profile(b.querySelector('canvas'), id); }
  box.addEventListener('keydown', e => { const k = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!k) return; e.preventDefault(); const ids = Object.keys(COURSES), i = (ids.indexOf(course) + k + ids.length) % ids.length; pick(ids[i]); box.children[i].focus(); });
}
function choosen() { for (const b of document.querySelectorAll('[data-course]')) { const id = b.dataset.course, on = id === course; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; b.querySelector('small').textContent = best[id] ? `Your best: ${feat(best[id])}` : COURSES[id].asks; b.classList.toggle('done', !!best[id]?.won); } }
function go(id) { course = id; choosen(); const b = $('courses').querySelector(`[data-course=${id}]`); if (b.offsetParent) $('courses').scrollTo({ left: b.offsetLeft - 40, behavior: calm ? 'auto' : 'smooth' }); }
pickers($('courses'), go);

// ---------------------------------------------------------------- riding
const scene = new Scene($('stage'));
let invited = null;                                // { room, course }: the friend's race we still need a bicycle for
let sent = null, rival = null, ghost = null;     // a bicycle from a link, the one we've been dared to beat, and its ride
let race = null;                                  // a live one: everybody's rides, and when it started
let ride = null, raf = 0, last = 0, bank = 0, photo = null, slow = 1;

const CALLS = { splash: 'Splash', broom: 'Broom wagon!', snap: 'Snap', bend: 'Creak', 'straight-on': 'It won’t turn', 'chain-off': 'Chain’s off', turned: 'It turns', finish: 'Arrivo!' };
let callT = 0; function call(text) { const c = $('call'); c.textContent = text; c.classList.remove('show'); void c.offsetWidth; c.classList.add('show'); clearTimeout(callT); callT = setTimeout(() => c.classList.remove('show'), 1500); }

function view(v) { document.body.dataset.view = v; if (v === 'draw') { paint(); } }

/** Everything the audience notices about a ride. */
function listen(r) {
  r.onsnap = l => { scene.burst((l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2); sound.snap(); };
  r.onevent = what => {
    if (CALLS[what] && !(r.fallen && what !== 'snap' && what !== 'splash')) call(CALLS[what]);
    if (what === 'bend') sound.creak();
    if (what === 'finish') { sound.fanfare(); shoot(); }
    if (what === 'fall') { sound.crash(); scene.burst(r.hip.x, r.hip.y, 12); slow = calm || race ? 1 : 0.28; shootAt = r.time + 0.22; }
  };
}
function begin() {
  cancelAnimationFrame(raf); race = null; hush();
  sound.start(); sound.bell();
  ride = new Ride(unpack(pack(drawing)), course);        // exactly what a link would hold, so a shared bicycle rides the same
  listen(ride);
  $('skip').disabled = false; $('skip').textContent = 'Skip to the paper';
  photo = null; shootAt = 0; slow = 1; bank = 0; last = 0; endAt = 0;
  ghost = rival ? new Ride(unpack(pack(rival.d)), course) : null; $('theirs').hidden = !ghost; $('standings').hidden = true;
  view('ride'); scene.resize(); scene.begin(ride); scene.ghosts = ghost ? [{ ride: ghost, limbs: null, name: rival.name || 'Theirs' }] : []; scene.focus = null; scene.solid = false;
  $('call').classList.remove('show');
  raf = requestAnimationFrame(loop);
}
let shootAt = 0, endAt = 0;

// the press photographer: a clean, closer frame of the big moment
function shoot() {
  const cv = document.createElement('canvas'), s = new Scene(cv);
  s.w = 968; s.h = 520; s.d = 1; cv.width = 968; cv.height = 520;
  s.begin(ride); s.cam.shake = 0; s.limbs = scene.limbs && structuredClone(scene.limbs); s.bits = scene.bits.map(b => ({ ...b }));
  const { rear, front, hip } = ride;
  const cx = (rear.x + front.x + hip.x) / 3, cy = (rear.y + front.y + hip.y) / 3;
  s.zoom = () => 1.02; s.cam = { x: cx + 40, y: cy + 24, z: Math.min(1.05, 760 / Math.max(500, Math.abs(front.x - rear.x) + 300)), shake: 0 };
  s.draw(0.0001);
  photo = cv;
}

function loop(t) {
  raf = requestAnimationFrame(loop);
  const real = Math.min(0.05, last ? (t - last) / 1000 : DT); last = t;
  if (race) return racing(real);
  slow += ((ride.fallen && ride.time - ride.fallen > 0.35) || !ride.fallen ? 1 - slow : 0) * Math.min(1, real * 4);
  bank += real * slow;
  while (bank >= DT) { if (ghost && !ghost.over) ghost.step(); if (!ride.over) ride.step(); bank -= DT; if (shootAt && ride.time >= shootAt && !photo) shoot(); }
  scene.follow(real); scene.draw(real * slow);
  const res = ride.result;
  $('dist').value = Math.floor(res.metres); if (ghost) $('theirs').textContent = `${rival?.name || 'Theirs'}: ${Math.floor(ghost.result.metres)} metres`;
  const speed = Math.hypot(ride.hip.vx, ride.hip.vy), m = res.metres;
  const loud = ride.course.cheer.some(([a, b]) => m > a && m < b) ? 1 : 0.35;
  sound.ride(ride.over ? 0 : speed, ride.fallen ? 0.9 : loud * Math.min(1, speed / 300 + 0.2));
  mini();
  if (ride.over) { endAt ||= t + 700; if (t > endAt) finish(); }
}

function mini() {
  const cv = $('profile'), d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight, g = cv.getContext('2d');
  if (!w) return;
  cv.width = w * d; cv.height = h * d; g.setTransform(d, 0, 0, d, 0, 0);
  const K = ride.course, F = K.finish, H = m => Math.max(-2.6, -K.ground(m * PPM) / PPM); let lo = Infinity, hi = -Infinity; for (let m = 0; m <= F; m += 2) { lo = Math.min(lo, H(m)); hi = Math.max(hi, H(m)); }
  const X = m => 6 + (m / F) * (w - 12), Y = m => h - 20 - ((H(m) - lo) / Math.max(3, hi - lo)) * (h - 34);
  const path = to => { g.beginPath(); g.moveTo(X(0), h - 8); for (let m = 0; m <= to; m += 1) g.lineTo(X(m), Y(m)); g.lineTo(X(to), h - 8); g.closePath(); };
  g.fillStyle = C.white; path(F); g.fill();
  const m = Math.max(0.5, ride.result.metres); g.fillStyle = C.ink; path(m); g.fill();
  for (const o of scene.ghosts) { const q = o.ride.result.metres; g.fillStyle = C.yellow; g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.arc(X(q), Y(q), 5, 0, 7); g.fill(); g.stroke(); }
  g.fillStyle = C.red; g.beginPath(); g.arc(X(m), Y(m), 7, 0, 7); g.fill(); g.strokeStyle = C.white; g.lineWidth = 2.5; g.stroke();
}

// the rest of the ride, as fast as it goes, in slices short enough to keep the page alive
$('skip').onclick = () => {
  if (race) return results();
  const mine = ride; cancelAnimationFrame(raf); sound.quiet(); $('skip').disabled = true; $('skip').textContent = 'Going to press…';
  const slice = () => {
    if (ride !== mine) return;
    for (const end = performance.now() + 12; !ride.over && performance.now() < end;) { if (ghost && !ghost.over) ghost.step(); ride.step(); if (shootAt && ride.time >= shootAt && !photo) shoot(); }
    $('dist').value = Math.floor(ride.result.metres); mini();
    if (ride.over) finish(); else setTimeout(slice);
  };
  slice();
};

// ---------------------------------------------------------------- the paper
let result = null;
// if theirs is still going, let it get where it's getting to
const settled = () => new Promise(ok => { const g = ghost, slice = () => { if (!g || g !== ghost) return ok(); for (const end = performance.now() + 12; !g.over && performance.now() < end;) g.step(); g.over ? ok() : setTimeout(slice); }; slice(); });
function compared() {
  const a = ride.result, b = ghost.result, d = Math.floor(a.metres) - Math.floor(b.metres), m = n => `${n} metre${n === 1 ? '' : 's'}`;
  if (d) return d > 0 ? `Yours got ${m(d)} further than theirs. Send it back to them.` : `Theirs got ${m(-d)} further. One more tube might do it.`;
  if (!a.won) return 'Exactly as far as theirs. Neither of you can draw a bicycle.'; const t = b.time - a.time; return Math.abs(t) < 0.05 ? 'Both finished, side by side.' : `Both finished. ${t > 0 ? 'Yours' : 'Theirs'} was ${Math.abs(t).toFixed(1)} seconds quicker.`;
}
async function finish() {
  cancelAnimationFrame(raf); sound.quiet(); const mine = ride; if (ghost && !ghost.over) { await settled(); if (ride !== mine) return; }
  if (!photo) shoot();
  result = verdict(ride);
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 800))]); } catch {}
  drawPaper($('page'), result, drawing, photo);
  $('page').setAttribute('aria-label', `Front page. ${result.head}. ${result.metres} metres. ${result.sub}`);
  record(); const ids = Object.keys(COURSES), n = ids[(ids.indexOf(course) + 1) % ids.length]; $('next').textContent = `Ride it on ${COURSES[n].name}`; $('next').onclick = () => { go(n); begin(); };
  $('after-title').textContent = ride.won ? 'You can draw a bicycle' : result.score === 4 ? 'So close' : 'Hold the front page';
  $('after-note').textContent = ghost ? compared() : ride.won ? 'Frame it. Or make it stranger and see if it still rides.' : 'Your drawing is still on the bench. One more tube might do it.';
  $('toast').textContent = '';
  view('paper'); $('paper').scrollTop = 0;
}

$('again').onclick = () => view('draw');
$('fresh').onclick = () => { clean(); view('draw'); };
$('replay').onclick = begin;
$('go').onclick = begin;

const toast = t => { $('toast').textContent = t; };
const write = async (t, ok) => { try { await navigator.clipboard.writeText(t); toast(ok); } catch { toast('Copying is blocked here. Take a screenshot instead.'); } };
$('copy').onclick = () => write(`I drew a bicycle from memory and rode it.\n“${result.head}”\n${result.metres} metres of ${ride.course.finish} on ${ride.course.name}. ${result.checks.map(c => (c.ok ? '✅' : '❌')).join('')}`, 'Copied. Paste it anywhere.');
$('link').onclick = () => write(location.href.split('#')[0] + '#' + (course === 'stage' ? '' : course + '-') + pack(drawing), 'Link copied. It opens with your bicycle on the bench.');
$('link').hidden = framed;

// saving: a normal download on a website, the viewer's own save dialog inside claude.ai
let saver = null;
if (framed) { $('save').hidden = true; window.claude?.use?.('downloads').then(d => { saver = d; $('save').hidden = !d; }).catch(() => {}); }
$('save').onclick = () => $('page').toBlob(async blob => {
  const filename = 'my-bicycle.png';
  if (saver) { try { await saver.save({ filename, data: blob }); toast('Saved.'); } catch { toast('Not saved.'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Saved as my-bicycle.png.');
}, 'image/png');

$('mute').onclick = () => { const on = sound.toggle(); $('mute').textContent = on ? 'Sound on' : 'Sound off'; $('mute').setAttribute('aria-pressed', !on); };

// ---------------------------------------------------------------- everybody else
let line = null, room = '', span = 'week', clock = 0;
const metresNow = r => Math.floor(r.result.metres), ordinal = n => ['', '1st', '2nd', '3rd'][n] || (n % 10 === 1 && n % 100 !== 11 ? `${n}st` : n % 10 === 2 && n % 100 !== 12 ? `${n}nd` : n % 10 === 3 && n % 100 !== 13 ? `${n}rd` : `${n}th`);
const GINO = () => ['Gino', 'Fausta', 'Learco', 'Alfonsina', 'Ottavio', 'Bruna', 'Costante', 'Pina', 'Vito', 'Rosa'][Math.floor(Math.random() * 10)] + ' ' + (2 + Math.floor(Math.random() * 197));
function hush() { line?.close(); line = null; clearInterval(clock); }

/** One line in a list of riders, with their bicycle. */
function rider(r, text, me, extra) {
  const li = document.createElement('li'), cv = document.createElement('canvas'), b = document.createElement('b'), t = document.createElement('span'); cv.width = 168; cv.height = 96; const g = cv.getContext('2d'); g.scale(0.33, 0.33); g.translate(-66, -72); const d = unpack(r.code); if (d) try { drawDesign(g, d); } catch {} b.textContent = r.name; t.textContent = text; li.classList.toggle('me', !!me); li.append(cv, b, t); if (extra) li.append(extra); return li;
}

// after riding alone: a place on the leaderboard
let posting = 0;
const theirs = () => !!sent && pack(sent) === pack(drawing);        // somebody else's bicycle, untouched
function record() {
  const r = ride.result, old = best[course], ahead = !old || (r.won ? !old.won || r.time < old.time : !old.won && r.metres > old.metres);
  if (ahead && r.metres >= 1) { best[course] = { metres: r.metres, time: r.time, won: r.won }; try { localStorage.setItem('best', JSON.stringify(best)); } catch {} choosen(); }
  $('post').hidden = !SERVER || r.metres < 1 || theirs(); if ($('post').hidden) return; $('post').querySelector('.pair').hidden = !!player.name; $('post-note').textContent = player.name ? '' : 'Pick a name for the leaderboard.'; $('post-name').value ||= player.name || GINO(); if (player.name) send();
}
async function send() {
  const n = ++posting, on = course; $('post-note').textContent = 'Checking your ride…';
  try { const d = await post('unrideable', on, '', pack(drawing)); if (n !== posting) return; $('post-note').textContent = d.improved ? `${ordinal(d.rank)} of ${d.total} on ${COURSES[on].name}${d.name === player.name ? '' : `, as “${d.name}”`}.` : `Your best is still ${ordinal(d.rank)} of ${d.total} on ${COURSES[on].name}.`; } catch (e) { if (n === posting) $('post-note').textContent = e.message; }
}
$('post').onsubmit = e => { e.preventDefault(); if (!$('post-name').value.trim()) return $('post-name').focus(); player.name = $('post-name').value; $('post').querySelector('.pair').hidden = true; send(); };

// the start line
function lineUp(where = '') {
  invited = null; duel();
  cancelAnimationFrame(raf); race = null; hush(); room = where; view('grid'); $('grid-title').textContent = room ? `Race a friend on ${COURSES[course].name}` : `Next race: ${COURSES[course].name}`; $('grid-toast').textContent = ''; $('lanes').replaceChildren(); $('grid-note').textContent = 'Walking to the start line…'; $('join-name').value = player.name || GINO();
  const mine = line = new Line('unrideable', course, room, m => { if (line === mine) hear(m); }); $('join').hidden = false; $('invite').textContent = room ? 'Copy the invitation' : 'Race a friend'; if (player.name && drawing.frame.length) enter();
  $('join').querySelector('button').textContent = drawing.frame.length ? 'Line up' : 'Draw a bicycle first';
}
function enter() { player.name = $('join-name').value; $('join').hidden = true; line.enter(pack(drawing), !theirs()); sound.start(); }
$('join').onsubmit = e => { e.preventDefault(); if (!drawing.frame.length) { const r = { room, course }; leaveGrid(); if (r.room) invited = r; duel(); return; } if (!$('join-name').value.trim()) return $('join-name').focus(); enter(); };
const more = n => { if (!(n > 0)) return []; const li = document.createElement('li'); li.className = 'more'; li.textContent = `and ${n} more`; return [li]; };
let grid = { field: [], at: 0, here: 1 };
function hear(m) {
  if (m.t === 'lost') { clearInterval(clock); if (document.body.dataset.view === 'grid') $('grid-note').textContent = 'The connection dropped. Trying again…'; return; }
  if (m.t === 'no') { $('grid-toast').textContent = m.why; $('join').hidden = false; line.entry = null; return; }
  if (m.t === 'race') return m.field.some(f => f.live && f.who === line.who) ? startRace(m) : undefined;
  if (m.t === 'hello' || m.t === 'grid' || m.t === 'here') { grid = { ...grid, ...m }; lanes(); }
}
function lanes() {
  if (document.body.dataset.view !== 'grid') return; const { field, here } = grid, inn = field.some(f => f.who === line.who);
  $('lanes').replaceChildren(...field.map(f => rider(f, f.who === line.who ? 'You' : 'Ready', f.who === line.who)), ...more(grid.in - field.length)); clearInterval(clock);
  const say = () => { const left = Math.max(0, Math.ceil((grid.at - line.now) / 1000)), others = here - 1; $('grid-note').textContent = grid.at ? (left ? `Starting in ${left}.` : 'Here we go.') + (inn && field.length === 1 ? ' If nobody else lines up, somebody will keep you company.' : '') : room ? (inn ? 'It starts when your friend has lined up. Send them the invitation.' : others > 0 ? 'Your friend is here.' : 'Your friend isn’t here yet.') : others > 0 ? `${others} other${others === 1 ? '' : 's'} at the start line.` : 'Nobody else is here yet. Line up, and somebody will keep you company.'; };
  say(); clock = setInterval(say, 250);
}
function leaveGrid() { hush(); room = ''; if (location.hash.startsWith('#room-')) try { window.history.replaceState(null, '', location.pathname + location.search); } catch {} view('draw'); }
$('grid-back').onclick = $('podium-back').onclick = leaveGrid;
$('invite').onclick = async () => { if (!room) lineUp(newRoom()); const link = location.href.split('#')[0] + `#room-${room}-${course}`; try { window.history.replaceState(null, '', link); } catch {} try { await navigator.clipboard.writeText(link); $('grid-toast').textContent = 'Invitation copied. Send it to somebody.'; } catch { $('grid-toast').textContent = 'Copy the address of this page and send it to somebody.'; } };

function startRace(m) {
  clearInterval(clock); cancelAnimationFrame(raf); $('mute').hidden = false; sound.start(); const rides = m.field.map(f => new Ride(unpack(f.code), course)), me = m.field.findIndex(f => f.live && f.who === line.who); ride = rides[me]; rides.forEach((r, i) => { if (i !== me) r.kit = KITS[(i - me + 7) % 7]; });
  race = { ...m, rides, me, begun: false, done: 0, count: 9 }; listen(ride); photo = null; shootAt = 0; slow = 1; last = 0; endAt = 0; ghost = null; $('theirs').hidden = true; $('standings').hidden = false; $('skip').disabled = false; $('skip').textContent = 'Skip to the result';
  view('ride'); scene.resize(); scene.begin(ride); scene.focus = null; scene.solid = true; scene.ghosts = rides.map((r, i) => ({ ride: r, limbs: null, name: m.field[i].name })).filter((_, i) => i !== me); raf = requestAnimationFrame(loop);
}
/** Everybody's clock says when it started, so a slow computer catches up instead of falling behind. */
function racing(real) {
  const t = (line ? line.now : Date.now()) - race.at; if (t < 0) { const n = Math.ceil(-t / 1000); if (n !== race.count && n <= 3) { race.count = n; call(String(n)); sound.tone(523, 0, 0.12, 0.2, 'triangle'); } scene.follow(real); scene.draw(real); standings(); return; }
  if (!race.begun) { race.begun = true; call('Via!'); sound.bell(); }
  const want = Math.floor(t / 1000 / DT); for (let k = 0; race.done < want && k < 90; k++, race.done++) for (const r of race.rides) if (!r.over) { r.step(); if (r === ride && shootAt && r.time >= shootAt && !photo) shoot(); }
  if ((ride.fallen && ride.time - ride.fallen > 2.4) || ride.over) { const up = race.rides.filter(r => !r.over && r.riding).sort((a, b) => b.hip.x - a.hip.x)[0]; scene.focus = up || scene.focus; }        // out of it: watch the others
  scene.follow(real); scene.draw(real); const res = ride.result; $('dist').value = Math.floor(res.metres); const speed = Math.hypot(ride.hip.vx, ride.hip.vy); sound.ride(ride.over ? 0 : speed, ride.fallen ? 0.6 : Math.min(1, speed / 300 + 0.2)); mini(); standings();
  if (race.rides.every(r => r.over)) { endAt ||= performance.now() + 900; if (performance.now() > endAt) results(); }
}
let shown = '';
function standings() {
  const rows = race.rides.map((r, i) => ({ r, f: race.field[i], i, k: r.won ? 1e6 - r.clock : r.result.metres })).sort((a, b) => b.k - a.k), html = rows.map(x => `${x.i}:${metresNow(x.r)}:${x.r.riding || x.r.won}`).join(); if (html === shown) return; shown = html;
  $('standings').replaceChildren(...rows.map(x => { const li = document.createElement('li'), b = document.createElement('b'), t = document.createElement('span'); b.textContent = x.f.name; t.textContent = x.r.won ? `${x.r.clock.toFixed(2)} s` : `${metresNow(x.r)} m`; li.append(b, t); li.style.setProperty('--kit', x.r.kit?.c || C.yellow); li.classList.toggle('me', x.i === race.me); li.classList.toggle('out', !x.r.riding && !x.r.won); return li; }));
}
function results() {
  cancelAnimationFrame(raf); sound.quiet(); const { field, me } = race, place = me + 1; clearInterval(clock);
  $('podium-title').textContent = place === 1 ? (field[me].won ? 'Primo!' : 'First, somehow') : `You came ${ordinal(place)}`; $('podium-note').textContent = `${COURSES[course].name}, ${field.length} riders${field.some(f => !f.live && !f.ours) ? '. The ones marked “record” came off the leaderboard' : ''}.`;
  $('places').replaceChildren(...field.map((f, i) => rider(f, feat(f) + (f.live ? '' : f.ours ? ', one of ours' : ', record'), i === me))); view('podium'); $('podium').scrollTop = 0; const r = field[me], old = best[course]; if (!old || (r.won ? !old.won || r.time < old.time : !old.won && r.metres > old.metres)) { best[course] = { metres: r.metres, time: r.time, won: r.won }; try { localStorage.setItem('best', JSON.stringify(best)); } catch {} choosen(); }
}
$('rematch').onclick = () => { if (!line) return lineUp(room); race = null; view('grid'); $('join').hidden = true; enter(); lanes(); };
$('press').onclick = () => { room = ''; while (!ride.over) { ride.step(); if (shootAt && ride.time >= shootAt && !photo) shoot(); } race = null; hush(); ghost = null; finish(); };
$('live').onclick = () => { if (!invited) return lineUp(); const { room: r, course: c } = invited; go(c); lineUp(r); };

// the leaderboard
let table = { board: [], week: [] };
async function showBoard() {
  view('board'); choosen(); $('ranks').replaceChildren(); $('board-note').textContent = 'Fetching the results…'; const on = course;
  try { const d = await boards('unrideable', on, ''); if (on !== course) return; table = d; ranks(); } catch (e) { $('board-note').textContent = e.message; }
}
function ranks() {
  const list = span === 'week' ? table.week : table.board; $('span-week').setAttribute('aria-pressed', span === 'week'); $('span-all').setAttribute('aria-pressed', span === 'all');
  $('board-note').textContent = list.length ? '' : span === 'week' ? 'Nobody has ridden here this week. It could be you.' : 'Nobody has ridden here yet. It could be you.';
  $('ranks').replaceChildren(...list.map(r => { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Race it'; b.setAttribute('aria-label', `Race ${r.name}’s bicycle`); b.onclick = () => { rival = { d: unpack(r.code), name: r.name }; sent = null; duel(); view('draw'); if (drawing.frame.length) begin(); }; return rider(r, feat(r), false, b); }));
}
$('tables').onclick = showBoard; $('board-back').onclick = () => view('draw'); $('span-week').onclick = () => { span = 'week'; ranks(); }; $('span-all').onclick = () => { span = 'all'; ranks(); };
pickers($('board-courses'), id => { go(id); showBoard(); });
$('live').hidden = $('tables').hidden = !SERVER;

// ---------------------------------------------------------------- start
addEventListener('resize', () => { scene.resize(); if (document.body.dataset.view === 'draw') paint(); });
new ResizeObserver(() => { if (!live && document.body.dataset.view === 'draw') paint(); }).observe($('sheet'));
function opened() {
  const room = /^#room-([a-z0-9]{4,20})-([a-z]+)$/.exec(location.hash); if (room && COURSES[room[2]]) { if (SERVER) { go(room[2]); lineUp(room[1]); } return; }
  const [, on = '', code] = /^#(?:([a-z]+)-)?(b1-.*)$/.exec(location.hash) || []; const d = code && unpack(code); if (!d) return; if (COURSES[on]) go(on);
  cancelAnimationFrame(raf); race = null; hush(); sound.quiet(); ride = null; live = null; if (history.length) remember();
  drawing = d; sent = structuredClone(d); rival = null; duel(); view('draw');
}
addEventListener('hashchange', opened);
document.addEventListener('visibilitychange', () => sound.hide(document.hidden));
icons(); choosen(); paint(); opened();
document.fonts?.ready.then(() => paint());
window.unrideable = { get ride() { return ride; }, get ghost() { return ghost; }, set(d) { drawing = structuredClone(d); paint(); }, begin, go, get race() { return race; }, get line() { return line; } };
