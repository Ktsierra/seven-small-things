import { SHEET, REAR, FRONT, WHEEL_R, buildFrame } from './build.js';
import { Ride, DT } from './physics.js';
import { Scene, C, drawWheel, saddleShape, barsShape } from './scene.js';
import { SAMPLES } from './samples.js';
import { groundY, PPM, FINISH_M, HAIRPIN_M, LANDMARKS } from './stage.js';
import { verdict } from './verdict.js';
import { drawPaper } from './paper.js';
import { pack, unpack } from './share.js';
import { sound } from './sound.js';

const $ = id => document.getElementById(id);
const blank = () => ({ frame: [], chain: [], saddle: null, bars: null, pedals: null });
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const framed = window.self !== window.top;

let drawing = blank(), history = [], tool = 'frame', live = null;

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
  $('undo').disabled = !history.length; $('clear').disabled = !drawing.frame.length && !drawing.chain.length && !drawing.saddle && !drawing.bars && !drawing.pedals;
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
  $('hint').textContent = rival ? 'Theirs will ride along as a ghost. Draw something better.' : sent ? 'Someone sent you this bicycle. Ride it, or fix it first.' : HINT;
}
$('duel').onclick = () => { if (rival) { rival = null; sent = null; duel(); return; } clean(); paint(); };
function clean() { if (sent && !rival) rival = structuredClone(sent);        // after trying theirs, a new one is an answer to it
  remember(); drawing = blank(); choose('frame'); duel(); if (location.hash) try { window.history.replaceState(null, '', location.pathname + location.search); } catch {} }
$('clear').onclick = () => { clean(); paint(); };
addEventListener('keydown', e => { if (document.body.dataset.view === 'draw' && (e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); $('undo').click(); } });
for (const [id, s] of Object.entries(SAMPLES)) {
  const b = document.createElement('button'); b.type = 'button'; b.id = 'sample-' + id; b.textContent = s.name;
  b.onclick = () => { remember(); drawing = structuredClone({ frame: s.frame, chain: s.chain, saddle: s.saddle, bars: s.bars, pedals: s.pedals }); paint(); };
  $('samples').append(b);
}

// ---------------------------------------------------------------- riding
const scene = new Scene($('stage'));
let sent = null, rival = null, ghost = null;     // a bicycle from a link, the one we've been dared to beat, and its ride
let ride = null, raf = 0, last = 0, bank = 0, photo = null, slow = 1;

const CALLS = { snap: 'Snap', bend: 'Creak', 'straight-on': 'It won’t turn', 'chain-off': 'Chain’s off', turned: 'It turns', finish: 'Arrivo!' };
let callT = 0; function call(text) { const c = $('call'); c.textContent = text; c.classList.remove('show'); void c.offsetWidth; c.classList.add('show'); clearTimeout(callT); callT = setTimeout(() => c.classList.remove('show'), 1500); }

function view(v) { document.body.dataset.view = v; if (v === 'draw') { paint(); } }

function begin() {
  cancelAnimationFrame(raf);
  sound.start(); sound.bell();
  ride = new Ride(unpack(pack(drawing)));        // exactly what a link would hold, so a shared bicycle rides the same
  ride.onsnap = l => { scene.burst((l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2); sound.snap(); };
  ride.onevent = what => {
    if (CALLS[what] && !(ride.fallen && what !== 'snap')) call(CALLS[what]);
    if (what === 'bend') sound.creak();
    if (what === 'finish') { sound.fanfare(); shoot(); }
    if (what === 'fall') { sound.crash(); scene.burst(ride.hip.x, ride.hip.y, 12); slow = calm ? 1 : 0.28; shootAt = ride.time + 0.22; }
  };
  $('skip').disabled = false; $('skip').textContent = 'Skip to the paper';
  photo = null; shootAt = 0; slow = 1; bank = 0; last = 0; endAt = 0;
  ghost = rival ? new Ride(unpack(pack(rival))) : null; scene.ghost = ghost && { ride: ghost, limbs: null }; $('theirs').hidden = !ghost;
  view('ride'); scene.resize(); scene.begin(ride);
  $('call').classList.remove('show');
  raf = requestAnimationFrame(loop);
}
let shootAt = 0, endAt = 0;

// the press photographer: a clean, closer frame of the big moment
function shoot() {
  const cv = document.createElement('canvas'), s = new Scene(cv);
  s.w = 968; s.h = 520; s.d = 1; cv.width = 968; cv.height = 520;
  s.begin(ride); s.limbs = scene.limbs && structuredClone(scene.limbs); s.bits = scene.bits.map(b => ({ ...b }));
  const { rear, front, hip } = ride;
  const cx = (rear.x + front.x + hip.x) / 3, cy = (rear.y + front.y + hip.y) / 3;
  s.zoom = () => 1.02; s.cam = { x: cx + 40, y: cy + 24, z: Math.min(1.05, 760 / Math.max(500, Math.abs(front.x - rear.x) + 300)), shake: 0 };
  s.draw(0.0001);
  photo = cv;
}

function loop(t) {
  raf = requestAnimationFrame(loop);
  const real = Math.min(0.05, last ? (t - last) / 1000 : DT); last = t;
  slow += ((ride.fallen && ride.time - ride.fallen > 0.35) || !ride.fallen ? 1 - slow : 0) * Math.min(1, real * 4);
  bank += real * slow;
  while (bank >= DT) { if (ghost && !ghost.over) ghost.step(); if (!ride.over) ride.step(); bank -= DT; if (shootAt && ride.time >= shootAt && !photo) shoot(); }
  scene.follow(real); scene.draw(real * slow);
  const res = ride.result;
  $('dist').value = Math.floor(res.metres); if (ghost) $('theirs').textContent = `Theirs: ${Math.floor(ghost.result.metres)} metres`;
  const speed = Math.hypot(ride.hip.vx, ride.hip.vy), m = res.metres;
  const loud = m < 14 || (m > 60 && m < 82) || m > 116 ? 1 : 0.35;
  sound.ride(ride.over ? 0 : speed, ride.fallen ? 0.9 : loud * Math.min(1, speed / 300 + 0.2));
  mini();
  if (ride.over) { endAt ||= t + 700; if (t > endAt) finish(); }
}

function mini() {
  const cv = $('profile'), d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight, g = cv.getContext('2d');
  if (!w) return;
  cv.width = w * d; cv.height = h * d; g.setTransform(d, 0, 0, d, 0, 0);
  const X = m => 6 + (m / FINISH_M) * (w - 12), Y = m => h - 20 - (-groundY(m * PPM) / PPM / 4.4) * (h - 34);
  const path = to => { g.beginPath(); g.moveTo(X(0), h - 8); for (let m = 0; m <= to; m += 1) g.lineTo(X(m), Y(m)); g.lineTo(X(to), h - 8); g.closePath(); };
  g.fillStyle = C.white; path(FINISH_M); g.fill();
  const m = Math.max(0.5, ride.result.metres); g.fillStyle = C.ink; path(m); g.fill();
  g.fillStyle = C.red; g.beginPath(); g.arc(X(m), Y(m), 7, 0, 7); g.fill(); g.strokeStyle = C.white; g.lineWidth = 2.5; g.stroke();
}

// the rest of the ride, as fast as it goes, in slices short enough to keep the page alive
$('skip').onclick = () => {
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
$('copy').onclick = () => write(`I drew a bicycle from memory and rode it.\n“${result.head}”\n${result.metres} metres of ${FINISH_M}. ${result.checks.map(c => (c.ok ? '✅' : '❌')).join('')}`, 'Copied. Paste it anywhere.');
$('link').onclick = () => write(location.href.split('#')[0] + '#' + pack(drawing), 'Link copied. It opens with your bicycle on the bench.');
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

// ---------------------------------------------------------------- start
addEventListener('resize', () => { scene.resize(); if (document.body.dataset.view === 'draw') paint(); });
new ResizeObserver(() => { if (!live && document.body.dataset.view === 'draw') paint(); }).observe($('sheet'));
function opened() {
  const d = unpack(location.hash); if (!d) return;
  cancelAnimationFrame(raf); sound.quiet(); ride = null; live = null; if (history.length) remember();
  drawing = d; sent = structuredClone(d); rival = null; duel(); view('draw');
}
addEventListener('hashchange', opened);
document.addEventListener('visibilitychange', () => sound.hide(document.hidden));
icons(); paint(); opened();
document.fonts?.ready.then(() => paint());
window.unrideable = { get ride() { return ride; }, get ghost() { return ghost; }, set(d) { drawing = structuredClone(d); paint(); }, begin };
