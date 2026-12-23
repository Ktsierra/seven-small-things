import { SHEET, buildBody, scan } from './body.js';
import { Creature, WORLDS, GENES, LIFE, HZ, METRE, attempt } from './world.js';
import { Learner } from './learn.js';
import { Actor, colourIn } from './actor.js';
import { Stage } from './stage.js';
import { CRAYONS, wax, rub, sheet } from './crayon.js';
import { ZOO } from './zoo.js';
import { pack, unpack, tidy } from './share.js';
import { SERVER, Line, boards, newRoom, player, post } from './online.js';

const $ = id => document.getElementById(id), framed = self !== top, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const view = v => { document.body.dataset.view = v; };

// ---------------------------------------------------------------- drawing
let strokes = [], eyes = [], undo = [], colour = 0, sticking = false, live = null, world = 'grass';
const pad = $('pad'), pg = pad.getContext('2d'); let done = null;       // finished strokes, already coloured in
CRAYONS.forEach((c, i) => { const b = document.createElement('button'); b.type = 'button'; b.id = 'crayon-' + i; b.style.setProperty('--c', c); b.setAttribute('aria-label', ['Red', 'Pink', 'Yellow', 'Brown', 'Green', 'Orange', 'Blue', 'Purple', 'Black'][i]); b.innerHTML = '<i></i>'; b.onclick = () => { colour = i; sticking = false; tools(); }; $('crayons').append(b); });
function tools() { [...$('crayons').children].forEach((b, i) => b.setAttribute('aria-pressed', !sticking && i === colour)); $('eye').setAttribute('aria-pressed', sticking); $('undo').disabled = !undo.length; $('clear').disabled = !strokes.length && !eyes.length; $('wake').disabled = !strokes.length; $('ghost').hidden = !!strokes.length || !!live; }
const settle = () => { done = strokes.length ? colourIn(strokes, scan(strokes)) : null; tools(); paint(); };
function eyeball(g, e) { g.fillStyle = '#fffefb'; g.strokeStyle = '#2b2a33'; g.lineWidth = 3; g.beginPath(); g.arc(e.x, e.y, e.r, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#2b2a33'; g.beginPath(); g.arc(e.x + e.r * 0.25, e.y + e.r * 0.2, e.r * 0.5, 0, 7); g.fill(); }
function paint() {
  const r = pad.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (!r.width) return; pad.width = r.width * d; pad.height = r.height * d; const k = pad.width / SHEET.w; pg.setTransform(k, 0, 0, k, 0, 0); pg.clearRect(0, 0, SHEET.w, SHEET.h);
  if (done) pg.drawImage(done, -70, -70, SHEET.w + 140, SHEET.h + 140); if (live) wax(pg, live.p, CRAYONS[live.c], live.w, strokes.length + 2); eyes.forEach(e => eyeball(pg, e));
}
const at = e => { const r = pad.getBoundingClientRect(); return [Math.max(8, Math.min(SHEET.w - 8, ((e.clientX - r.left) / r.width) * SHEET.w)), Math.max(8, Math.min(SHEET.h - 8, ((e.clientY - r.top) / r.height) * SHEET.h))]; };
const keep = () => { undo.push([strokes.slice(), eyes.slice()]); if (undo.length > 60) undo.shift(); };
pad.addEventListener('pointerdown', e => { if (live || e.button) return; e.preventDefault(); const p = at(e); if (sticking) { keep(); eyes = [...eyes.slice(-11), { x: Math.round(p[0] / 4) * 4, y: Math.round(p[1] / 4) * 4, r: 14 }]; tools(); paint(); return; } pad.setPointerCapture(e.pointerId); live = { c: colour, w: 26, p: [...p], id: e.pointerId }; tools(); paint(); });
pad.addEventListener('pointermove', e => { if (!live || live.id !== e.pointerId) return; for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = at(q), n = live.p.length; if (Math.hypot(p[0] - live.p[n - 2], p[1] - live.p[n - 1]) > 4) live.p.push(...p); } paint(); });
const lift = e => { if (!live || live.id !== e.pointerId) return; const s = { c: live.c, w: live.w, p: live.p }; live = null; if (s.p.length === 2) s.p.push(s.p[0] + 4, s.p[1]); keep(); strokes = [...strokes, s].slice(-60); settle(); };
pad.addEventListener('pointerup', lift); pad.addEventListener('pointercancel', lift);
$('eye').onclick = () => { sticking = !sticking; tools(); };
$('undo').onclick = () => { if (undo.length) { [strokes, eyes] = undo.pop(); settle(); } };
$('clear').onclick = () => { keep(); strokes = []; eyes = []; settle(); };
addEventListener('keydown', e => { if (document.body.dataset.view === 'draw' && (e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); $('undo').click(); } });
for (const [id, z] of Object.entries(ZOO)) { const b = document.createElement('button'); b.type = 'button'; b.id = 'zoo-' + id; b.textContent = z.name; b.onclick = () => { keep(); strokes = structuredClone(z.strokes); eyes = structuredClone(z.eyes); settle(); }; $('zoo').append(b); }

// ---------------------------------------------------------------- learning
const cores = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)); let crew = [], job = 0, learner = null, body = null, picture = null, history = [], champ = null, first = null, tries = 0, resting = 0, busy = false;
function hire() {
  if (crew.length) return; try { for (let i = 0; i < cores; i++) { const w = new Worker(new URL('./trainer.js', import.meta.url), { type: 'module' }); w.onmessage = got; w.onerror = () => { crew.forEach(x => x.terminate()); crew = []; busy = false; batch = null; if (learner) schedule(); }; crew.push(w); } } catch { crew = []; }
}
let batch = null;
function generation() {
  if (busy || !learner) return; const t = learner.ask().map(tidy); if (!tries && first) t[0] = first; batch = { id: ++job, t, s: new Array(t.length), left: 0 }; busy = true; const n = Math.ceil(t.length / Math.max(1, crew.length));
  if (!crew.length) { const b = batch; let i = 0; const one = () => { if (batch !== b) return; const end = performance.now() + 9; while (i < b.t.length && performance.now() < end) { b.s[i] = attempt(body, b.t[i], world); i++; } if (i < b.t.length) setTimeout(one, 8); else finish(b); }; one(); return; }
  for (let i = 0, w = 0; i < t.length; i += n, w++) { batch.left++; crew[w].postMessage({ id: batch.id, from: i, tries: t.slice(i, i + n) }); }
}
function got(e) { const m = e.data; if (!batch || m.id !== batch.id) return; m.scores.forEach((s, i) => { batch.s[m.from + i] = s; }); if (--batch.left === 0) finish(batch); }
function finish(b) {
  busy = false; batch = null; if (!learner) return; const was = learner.best?.score ?? -1e9; learner.tell(b.t, b.s.map(q => q.score)); tries += b.t.length; total = tries; const best = learner.best;
  if (best.score > was + 0.005) { champ = { genes: best.genes, score: best.score, far: b.s[b.t.indexOf(b.t.find((_, i) => b.s[i].score === best.score))].far, gen: history.length, tries }; resting = 0; } else resting++;
  history.push({ score: best.score, far: champ.far, genes: champ.genes, tries }); chart(); climb();
  if (rival && !rival.told && !race && world === rival.world && champ.far > rival.far + 0.3) { rival.told = true; toast('It’s fast enough to win now. Race it!'); }
  // stuck in a rut: spread out again around the best idea so far
  if (resting > 0 && resting % 34 === 0 || learner.sigma < 0.03) learner.reset(champ.genes, 0.35 + 0.25 * Math.random());
  if (resting > 260) { learner = null; tell(); return; } schedule();
}
let waitT = 0; function schedule() { clearTimeout(waitT); if (document.hidden || document.body.dataset.view !== 'walk') return; waitT = setTimeout(generation, history.length < 12 ? 130 : resting > 60 ? 160 : 12); }
document.addEventListener('visibilitychange', () => { if (!document.hidden && learner && !busy) schedule(); });

// ---------------------------------------------------------------- the show
const stage = new Stage($('stage')); let actor = null, ghost = null, now = null, raf = 0, last = 0, bank = 0, told = 0, showing = null, dust = [];
function start(genes = null) {
  if (rival && !genes) setWorld(rival.world);        // same ground for both
  // go through the packed form, so what we train is exactly what a link will contain
  const d = unpack(pack({ strokes, eyes: eyes.length ? eyes : guessEyes(), world })); body = buildBody(d.strokes);
  if (!body) { $('hint').textContent = 'That’s too small to have muscles. Draw it bigger.'; return; } hint(); if (race) endRace();
  shared = d; picture = colourIn(d.strokes, body); actor = new Actor(body, picture, d.eyes); ghost = new Actor(body, picture, d.eyes); view('walk'); fit(); hire(); total = 0; first = null; taught = !!genes; mark = null; placed = null; train(genes, taught ? 'taught' : ''); if (invited) { const { room: r, world: w } = invited; invited = null; if (w !== world) { setWorld(w); train(champ?.genes || null, 'ground'); } lineUp(r); }
}
let shared = null, total = 0, taught = false;     // tries on every kind of ground, and whether somebody else drew it
function guessEyes() { const s = scan(strokes); if (!s.box) return []; const { x0, x1, y0, y1 } = s.box, r = Math.max(9, Math.min(17, (x1 - x0) * 0.05)); let best = null; for (let y = y0 + r; y < y0 + (y1 - y0) * 0.6; y += 8) for (let x = x1 - r; x > x0 + (x1 - x0) * 0.35; x -= 8) { let n = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) n += s.solid[Math.floor((y + j * r * 0.5) / 4) * s.FW + Math.floor((x + i * r * 0.5) / 4)] || 0; const q = n * 10 + (x - x0) / (x1 - x0) * 40 - (y - y0) / (y1 - y0) * 60; if (n > 15 && (!best || q > best.q)) best = { x, y, q }; } if (!best) return []; const w = r * 2.5, two = s.solid[Math.floor(best.y / 4) * s.FW + Math.floor((best.x - w) / 4)]; return (two ? [{ x: best.x - w, y: best.y, r }, { x: best.x, y: best.y, r }] : [{ x: best.x, y: best.y, r }]).map(e => ({ x: Math.round(e.x), y: Math.round(e.y), r })); }

// ---------------------------------------------------------------- racing
// Somebody to beat: a creature with everything it knew when the challenge was made
let rival = null, race = null, given = null;
const DRAWN = 'Legs help, but they aren’t required.', hint = () => { $('hint').textContent = rival ? `Draw something faster. It has to beat ${rival.far.toFixed(1)} metres in ${LIFE - 1} seconds.` : DRAWN; $('drop').hidden = !rival; };
const label = () => { const b = $('race'); b.textContent = rival ? (race && !race.over ? 'Racing…' : 'Race it') : taught ? 'Draw one to race it' : 'Race it against another'; b.disabled = !champ || !!race && !race.over; b.classList.toggle('go', !!rival || taught); b.hidden = !!SERVER && !rival && !taught; };
$('drop').onclick = () => { rival = null; hint(); };
const walker = (o, on = world) => ({ c: new Creature(o.body, o.genes, on), actor: new Actor(o.body, o.picture, o.eyes), name: o.name || 'Them', start: null });
$('race').onclick = () => {
  if (rival) { unline(); play(champ); race = { foes: [walker(rival)], over: false }; document.body.classList.add('racing'); $('say').textContent = 'Ready…'; label(); return; }
  const genes = taught && given ? given : champ.genes; rival = { body, picture, eyes: shared.eyes, genes, world, far: Math.max(0, attempt(body, genes, world).far), told: false }; leave(); keep(); strokes = []; eyes = []; settle(); hint();
};
const gone = w => (w.start === null ? 0 : (w.c.at - w.start) / METRE);
function running() { // the race so far, once a frame
  const r = race, mine = now.start === null ? 0 : (now.at - now.start) / METRE, left = LIFE - now.t; if (r.live) return together(mine, left);
  const them = gone(r.foes[0]), who = rival?.name || 'They', at = rival?.name ? `${who} is` : 'They’re';
  if (!r.over && left <= 0) { r.over = now.t; const d = mine - them; r.text = Math.abs(d) < 0.05 ? 'A dead heat!' : d > 0 ? `You win by ${d.toFixed(1)} metres!` : `${who} ${rival?.name ? 'wins' : 'win'} by ${(-d).toFixed(1)} metres. ${learner ? 'Let it practise and try again.' : 'It can’t get any faster, so draw something else.'}`; r.mine = mine; $('say').textContent = r.text; label(); }
  if (!r.over) $('say').textContent = now.start === null ? 'Ready…' : `${at} at ${them.toFixed(1)} metres. ${Math.ceil(left)} second${Math.ceil(left) === 1 ? '' : 's'} left.`; else if (now.t > r.over + 5) { endRace(); play(champ); }
  return r.over ? r.mine : mine;
}
let tags = [];
function tagged(c, text, down, you) { // whose is whose
  const g = stage.g; let top = -1e9; for (let i = 0; i < c.n; i++) top = Math.max(top, c.y[i]); const x = stage.X(c.at); const y = Math.max(race.foes.length > 1 ? 40 : $('score').getBoundingClientRect().bottom + 36, stage.Y(top) + down * stage.z - 16); if (race.foes.length > 1 && tags.some(t => Math.abs(t - x) < 88)) return; tags.push(x);        // in a crowd, only whoever has room gets a name
  g.font = '800 18px "Playpen Sans", cursive'; g.textAlign = 'center'; const w = g.measureText(text).width + 20; g.fillStyle = you ? '#d9382c' : '#2b2a33'; g.beginPath(); g.roundRect(x - w / 2, y - 26, w, 27, 8); g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.lineTo(x, y + 8); g.fill(); if (stage.dark && !you) { g.strokeStyle = '#d9d9e6'; g.lineWidth = 2; g.stroke(); } g.fillStyle = '#fffefb'; g.fillText(text, x, y - 6);
}
function endRace() { race = null; tags = []; document.body.classList.remove('racing'); stage.z = stage.full; label(); }

function train(genes = null, why = '') {
  if (race) endRace();
  crew.forEach(w => w.postMessage({ body, world })); learner = new Learner(GENES, { pop: Math.max(18, cores * 3), sigma: genes ? 0.3 : 0.62, mean: genes, seed: (Math.random() * 1e9) | 0 }); history = []; champ = null; tries = total; resting = 0; busy = false; batch = null;
  if (genes) { champ = { genes: tidy(genes), ...attempt(body, tidy(genes), world), gen: 0, tries: total, why }; learner.best = { score: champ.score, genes: champ.genes, gen: 0 }; history.push({ score: champ.score, far: champ.far, genes: champ.genes, tries: total, why }); }
  else { first ||= learner.ask().map(tidy)[0]; }
  play(genes ? champ : { genes: first, tries: 1, gen: 0, first: true }); chart(); schedule();
}
function play(run) { if (race) endRace(); showing = run; now = new Creature(body, run.genes, world); now.start = null; stage.begin(0); bank = 0; dust = []; tell(); }
const nth = n => n.toLocaleString('en');
function tell() {
  const s = showing; label(); if (!s) return; if (!race) $('say').textContent = s.first ? (s.again ? 'This was its very first try.' : 'Its very first try. It has no idea what it’s doing.') : s.why === 'taught' ? `Somebody taught it this.${learner ? ' It’s still practising.' : ''}` : s.why === 'ground' ? 'New ground. Let’s see if it can cope.' : `Try ${nth(s.tries)}.${learner ? ' Still practising.' : ' That’s as good as it gets, for now.'}`;
  $('cap').textContent = champ ? `Best in ${LIFE - 1} seconds: ${Math.max(0, champ.far).toFixed(1)} metres, ${champ.tries ? `after ${nth(champ.tries)} tries` : 'and it came like that'}` : 'Trying things out…'; $('first').disabled = !first;
}
let puff = 0;
function loop(t) {
  raf = requestAnimationFrame(loop); if (document.body.dataset.view !== 'walk' || !now) { last = t; return; } const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t; bank += dt;
  if (race?.live) { // everybody's clock says when it started, so a slow computer catches up instead of falling behind
    const t = (line ? line.now : Date.now()) - race.at; bank = t < 0 ? 0 : Math.min(60, Math.floor((t / 1000) * HZ) - race.done + 0.5) / HZ;
  }
  while (bank >= 1 / HZ) { bank -= 1 / HZ; const was = now.touch.slice(); now.step(); if (race) { race.done = (race.done || 0) + 1; for (const f of race.foes) { f.c.step(); if (f.start === null && f.c.t > 0.9) f.start = f.c.at; } } if (now.start === null && now.t > 0.9) now.start = now.at; if (puff <= 0) for (let i = 0; i < now.n; i++) if (now.touch[i] && !was[i] && now.py[i] - now.y[i] > 1.6) { dust.push({ x: now.x[i], y: now.world.ground(now.x[i]), t: 0 }); step(now.py[i] - now.y[i]); puff = 0.07; break; } puff -= 1 / HZ; }
  const c = now, far = race ? running() : c.start === null ? 0 : (c.at - c.start) / METRE;
  if (race) { // everybody in the picture, yours nearest
    const all = [c.at, ...race.foes.map(f => f.c.at)], a = Math.min(...all.filter(q => q > Math.max(...all) - 1100 || q === c.at)), b = Math.max(...all), n = race.foes.length, z = Math.max(0.24, Math.min(stage.full, (stage.w * 0.36) / ((b - a) / 2 + 190))); stage.z += (z - stage.z) * Math.min(1, dt * 3); stage.draw((a + b) / 2 + 60, dt); tags = [];
    race.foes.forEach((f, i) => { const y = n > 1 ? (i * 26) / n : 0; f.actor.draw(stage.g, f.c, stage.X, q => stage.Y(q) + y * stage.z, 1, dt); }); actor.draw(stage.g, c, stage.X, y => stage.Y(y) + (n > 1 ? 34 : 26) * stage.z, 1, dt); tagged(c, 'You', n > 1 ? 34 : 26, true); [...race.foes].sort((p, q) => q.c.at - p.c.at).forEach(f => tagged(f.c, f.name, 0, false));
  } else { stage.draw(c.at + 60, dt); g_dust(dt); actor.draw(stage.g, c, stage.X, stage.Y, 1, dt); }
  if (t - told > 90) { told = t; $('big').value = far.toFixed(1); }
  // when a run is over, show the newest champion; if there's nothing better, let it run on
  if (race) return; const s = showing, long = s.first ? 5.2 : c.t > LIFE + 26 ? 0 : 6.5; if (c.t > long && (s.first ? champ : champ && champ !== s && champ.score > (s.score ?? -9) * 1.04 + 0.1 || c.t > LIFE + 26)) play(champ || s);
}
function g_dust(dt) { const g = stage.g; g.strokeStyle = stage.dark ? '#d9d9e6' : '#8a7a63'; g.lineWidth = 2.5; for (const d of dust) { d.t += dt; const k = d.t / 0.35; if (k > 1) continue; g.globalAlpha = 1 - k; const X = stage.X(d.x), Y = stage.Y(d.y); g.beginPath(); for (const s of [-1, 1]) { g.moveTo(X + s * (6 + k * 14), Y - 4 - k * 6); g.lineTo(X + s * (12 + k * 20), Y - 8 - k * 14); } g.stroke(); } g.globalAlpha = 1; dust = dust.filter(d => d.t < 0.35); }

function chart() {
  const c = $('chart'), d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight, g = c.getContext('2d'); if (!w) return; c.width = w * d; c.height = h * d; g.setTransform(d, 0, 0, d, 0, 0);
  const n = history.length; tell(); if (n < 2) return; const top = Math.max(1, ...history.map(q => q.far)) * 1.08, X = i => 6 + (i / Math.max(1, n - 1)) * (w - 14), Y = v => h - 6 - (Math.max(0, v) / top) * (h - 14), p = []; const step = Math.max(1, Math.floor(n / 90)); for (let i = 0; i < n; i += step) p.push(X(i), Y(history[i].far)); p.push(X(n - 1), Y(history[n - 1].far));
  g.strokeStyle = '#e3ded4'; g.lineWidth = 2; for (let m = 5; m < top; m += top > 30 ? 10 : 5) { g.beginPath(); g.moveTo(4, Y(m)); g.lineTo(w - 4, Y(m)); g.stroke(); }
  wax(g, p, CRAYONS[shared?.strokes[0]?.c ?? 0], 7, 4); g.fillStyle = '#2b2a33'; g.beginPath(); g.arc(X(n - 1), Y(history[n - 1].far), 5, 0, 7); g.fill();
}
const racingNow = () => !!race?.live && !race.over;        // no looking back in the middle of a race
$('chart').onclick = e => { if (history.length < 2 || racingNow()) return; const r = $('chart').getBoundingClientRect(), i = Math.max(0, Math.min(history.length - 1, Math.round(((e.clientX - r.left - 6) / (r.width - 14)) * (history.length - 1)))); const q = history[i]; play({ ...q, gen: i }); };
// the same with the arrow keys: step back through everything it has been
$('chart').onkeydown = e => { const by = { ArrowLeft: -1, ArrowRight: 1, Home: -1e9, End: 1e9 }[e.key]; if (!by || history.length < 2 || racingNow()) return; e.preventDefault(); const n = history.length - 1, i = Math.max(0, Math.min(n, (showing.gen ?? n) + by * Math.max(1, Math.round(n / 24)))); play({ ...history[i], gen: i }); const c = $('chart'); c.setAttribute('aria-valuenow', Math.round((i / n) * 100)); c.setAttribute('aria-valuetext', `Try ${history[i].tries}, ${Math.max(0, history[i].far).toFixed(1)} metres`); };

for (const [id, w] of Object.entries(WORLDS)) { const b = document.createElement('button'); b.type = 'button'; b.id = 'world-' + id; b.textContent = w.name; b.onclick = () => { if (id === world) return; setWorld(id); if (document.body.dataset.view === 'walk') train(champ?.genes || null, 'ground'); }; $('worlds').append(b); }
function setWorld(id) { if (line && id !== world) unline(); world = id; placed = null; label2(); stage.set(id); document.body.classList.toggle('dark', stage.dark); [...$('worlds').children].forEach(b => b.setAttribute('aria-pressed', b.id === 'world-' + id)); }
function leave() { unline(); if (race) endRace(); learner = null; clearTimeout(waitT); now = null; if (location.hash) history_clean(); view('draw'); }
$('back').onclick = () => { leave(); settle(); hint(); };
const history_clean = () => { try { window.history.replaceState(null, '', location.pathname + location.search); } catch {} };
$('first').onclick = () => { if (first && !racingNow()) play({ genes: first, tries: 1, first: true, again: true }); };

// ---------------------------------------------------------------- showing off
let toastT = 0; const toast = t => { $('toast').textContent = t; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').textContent = ''; }, Math.max(3200, t.length * 75)); };
$('link').hidden = framed; $('link').onclick = async () => { const u = location.href.split('#')[0] + '#' + pack({ ...shared, world, genes: (champ || showing).genes }); try { await navigator.clipboard.writeText(u); toast('Copied. The link remembers everything it learned.'); } catch { toast('Copying is blocked here.'); } };
let saver = null; if (framed) { $('save').hidden = true; window.claude?.use?.('downloads').then(d => { saver = d; $('save').hidden = !d; }).catch(() => {}); }
$('save').onclick = () => {
  // a strip of poses: where it was every so often, over its best run
  const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;left:-9999px;width:1400px;height:700px'; document.body.append(c); const s = new Stage(c); s.world = world; s.resize(150); s.d = 1; c.width = 1400; c.height = 700; s.paint(); const run = new Creature(body, (champ || showing).genes, world), a = new Actor(body, picture, shared.eyes); for (let i = 0; i < HZ * 1.2; i++) run.step(); const x0 = run.at; const wide = body.nx * body.size;
  const poses = []; for (let i = 0; i < HZ * 14 && poses.length < 6; i++) { run.step(); if (run.at - x0 > poses.length * Math.max(170, wide * 0.8)) { const q = Object.create(run); q.x = run.x.slice(); q.y = run.y.slice(); poses.push(q); } } const end = poses.length ? poses[poses.length - 1].at : run.at; s.z = Math.min(1, 1180 / (end - x0 + wide + 120)); s.cam = x0 - wide / 2 + (1400 * 0.36 - 70) / s.z; s.draw(s.cam, 0); (poses.length ? poses : [run]).forEach((q, i) => a.draw(s.g, q, s.X, s.Y, i === poses.length - 1 || !poses.length ? 1 : 0.28 + 0.1 * i));
  const g = s.g; g.textAlign = 'left'; g.fillStyle = s.dark ? '#fffbe8' : '#2b2a33'; g.font = '800 84px "Playpen Sans", cursive'; g.fillText(`${Math.max(0, champ?.far ?? 0).toFixed(1)} metres`, 50, 180); g.font = '700 30px "Playpen Sans", cursive'; g.fillText(!taught ? `I drew it. It learned to walk in ${nth(champ?.tries || tries)} tries.` : champ.tries ? `It came to me walking. It has practised ${nth(champ.tries)} more times since.` : 'Somebody drew it and taught it to walk.', 54, 230);
  c.toBlob(async blob => { c.remove(); const filename = 'first-steps.png'; if (saver) { try { await saver.save({ filename, data: blob }); toast('Saved.'); } catch { toast('Not saved.'); } return; } const l = document.createElement('a'); l.href = URL.createObjectURL(blob); l.download = filename; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 5000); toast('Saved as first-steps.png'); });
};
let ac = null; addEventListener('pointerdown', () => { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {} });
function step(v) { if (!ac || !body || document.hidden) return; const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; const f = 90 + 5200 / (body.nx * body.size + 20) * (0.9 + Math.random() * 0.2); o.frequency.setValueAtTime(f * 1.7, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); g.gain.setValueAtTime(Math.min(0.09, v * 0.012), t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.1); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.12); }

// ---------------------------------------------------------------- everybody else
let line = null, room = '', invited = null, ticking = 0, mark = null, placed = null, busyPosting = false, cast = new Map();
const ordinal = n => { const t = n % 100, u = n % 10; return n + (t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][u] || 'th'); }, metres = v => `${Math.max(0, v).toFixed(1)} m`;
const SOMEONE = () => ['Biscuit', 'Pickle', 'Waffle', 'Noodle', 'Button', 'Pepper', 'Muffin', 'Sprout', 'Turnip', 'Dumpling'][Math.floor(Math.random() * 10)] + ' ' + (2 + Math.floor(Math.random() * 97));
const myCode = () => pack({ ...shared, world, genes: champ.genes }), label2 = () => { $('rank').textContent = placed ? `${ordinal(placed.rank)} of ${placed.total} on ${WORLDS[world].name.toLowerCase()}` : 'Leaderboard'; };
/** A creature out of a link, ready to be drawn. Colouring in takes a moment, so it's done once. */
function meet(code) { if (cast.has(code)) return cast.get(code); const d = unpack(code), b = d && buildBody(d.strokes), o = b ? { body: b, picture: colourIn(d.strokes, b), eyes: d.eyes, genes: d.genes, strokes: d.strokes } : null; if (cast.size > 60) cast.clear(); cast.set(code, o); return o; }
function portrait(o) { const c = document.createElement('canvas'); c.width = 144; c.height = 104; if (!o) return c; const g = c.getContext('2d'), { box } = o.body, w = box.x1 - box.x0 + 40, h = box.y1 - box.y0 + 40, k = Math.min(144 / w, 104 / h); g.setTransform(k, 0, 0, k, 72 - ((box.x0 + box.x1) / 2) * k, 52 - ((box.y0 + box.y1) / 2) * k); g.drawImage(o.picture, -70, -70, SHEET.w + 140, SHEET.h + 140); o.eyes.forEach(e => eyeball(g, e)); return c; }
function walkerRow(r, text, me, extra) { const li = document.createElement('li'), b = document.createElement('b'), t = document.createElement('span'); b.textContent = r.name; t.textContent = text; li.classList.toggle('me', !!me); li.append(portrait(meet(r.code)), b, t); if (extra) li.append(extra); return li; }

// once you have a name, the leaderboard hears about it whenever yours gets better
async function climb() {
  if (!SERVER || !player.name || !champ || busyPosting || taught || champ.far < 0.5 || (mark && mark.world === world && (champ.far < mark.far + 0.25 || Date.now() - mark.t < 9000))) return;
  busyPosting = true; const on = world, far = champ.far, before = mark?.world === on ? mark.far : 0; mark = { world: on, far, t: Date.now() };
  try { const d = await post('first-steps', on, '', myCode()); if (on === world) { if (placed && d.rank < placed.rank) toast(`Up to ${ordinal(d.rank)}!`); placed = d; label2(); } } catch (e) { if (/ours|line for line/.test(e.message)) { mark.far = 1e9; toast(e.message); } else mark.far = before; }        // anything else is worth another try in a while
  busyPosting = false;
}

function lineUp(where = '') {
  if (race) endRace(); unline(); room = where; const w = WORLDS[world].name.toLowerCase(); $('lineup').hidden = false; document.body.classList.add('lined'); $('lineup-title').textContent = room ? `Race a friend on ${w}` : `Next race: ${w}`; $('lineup-note').textContent = 'Walking to the start…'; $('lanes').replaceChildren(); $('again').hidden = true; $('invite').hidden = false; $('invite').textContent = room ? 'Copy the invitation' : 'Race a friend';
  const mine = line = new Line('first-steps', world, room, m => { if (line === mine) hear(m); }); $('join').hidden = !!player.name; $('join-name').value = player.name || SOMEONE(); if (player.name) enter();
}
function enter() { $('join').hidden = true; if (!champ) { const l = line; setTimeout(() => { if (line === l) enter(); }, 300); return; } line.enter(myCode(), !taught); }
function unline() { clearInterval(ticking); line?.close(); line = null; $('lineup').hidden = true; document.body.classList.remove('lined'); if (location.hash.startsWith('#room-')) history_clean(); room = ''; }
$('join').onsubmit = e => { e.preventDefault(); if (!$('join-name').value.trim()) return $('join-name').focus(); player.name = $('join-name').value; enter(); climb(); };
$('live').onclick = () => lineUp(); $('again').onclick = () => { if (race) endRace(); play(champ); $('again').hidden = true; $('lanes').replaceChildren(); if (line) enter(); else lineUp(room); }; $('unline').onclick = () => { if (race) { endRace(); play(champ); } unline(); };
$('invite').onclick = async () => { if (!room) lineUp(newRoom()); const link = location.href.split('#')[0] + `#room-${room}-${world}`; try { window.history.replaceState(null, '', link); } catch {} try { await navigator.clipboard.writeText(link); toast('Invitation copied. Send it to somebody.'); } catch { toast('Copy this page’s address and send it to somebody.'); } };
const more = n => { if (!(n > 0)) return []; const li = document.createElement('li'); li.className = 'more'; li.textContent = `and ${n} more`; return [li]; };
let grid = { field: [], at: 0, here: 1 }, refreshed = 0;
function hear(m) {
  if (m.t === 'lost') { clearInterval(ticking); if (!race && $('again').hidden) $('lineup-note').textContent = 'The connection dropped. Trying again…'; return; }
  if (m.t === 'no') { $('lineup-note').textContent = m.why; line.entry = null; $('again').hidden = false; return; }
  if (m.t === 'race') { if (m.field.some(f => f.live && f.who === line.who)) startRace(m); return; }
  if (m.t === 'hello' || m.t === 'grid' || m.t === 'here') { grid = { ...grid, ...m }; if (!race) waiting(); }
}
function waiting() {
  const { field } = grid, inn = field.some(f => f.who === line.who); if ($('again').hidden) $('lanes').replaceChildren(...field.map(f => walkerRow(f, f.who === line.who ? 'You' : 'Ready', f.who === line.who)), ...more(grid.in - field.length)); clearInterval(ticking);
  const say = () => {
    if (race || !line) return; const left = Math.ceil((grid.at - line.now) / 1000), others = grid.here - 1; if (!$('again').hidden) return;
    $('lineup-note').textContent = grid.at ? (left > 0 ? `Starting in ${left}.` : 'Here we go.') + (inn && field.length === 1 ? ' If nobody else comes, somebody will keep you company.' : learner && inn ? ' Yours is still practising.' : '') : room ? (inn ? 'It starts when your friend has lined up. Send them the invitation. Yours keeps practising.' : 'Your friend’s race.') : others > 0 ? `${others} other${others === 1 ? '' : 's'} here.` : 'Nobody else is here yet.';
    if (inn && left > 1 && left < 5 && refreshed !== grid.at && champ && line.entry !== myCode()) { refreshed = grid.at; line.enter(myCode(), !taught); }       // it has learned something since
  }; say(); ticking = setInterval(say, 250);
}
function startRace(m) {
  clearInterval(ticking); const me = m.field.findIndex(f => f.live && f.who === line.who), mine = unpack(m.field[me].code); play({ ...champ, genes: mine.genes }); $('lineup-title').textContent = 'And they’re off'; $('lineup-note').textContent = `${m.field.length} creatures, ${LIFE - 1} seconds.`;
  race = { live: true, at: m.at, done: 0, over: false, field: m.field, me, foes: m.field.map((f, i) => (i === me ? null : meet(f.code) && { ...walker({ ...meet(f.code), name: f.name }), f })).filter(Boolean) }; document.body.classList.add('racing'); $('say').textContent = 'Ready…'; $('invite').hidden = true; label(); order();
}
let ordered = '';
function order() { // the list follows the race
  const rows = [{ f: race.field[race.me], d: now.start === null ? 0 : (now.at - now.start) / METRE, me: true }, ...race.foes.map(w => ({ f: w.f, d: gone(w) }))].sort((a, b) => b.d - a.d), key = rows.map(r => r.f.who).join(); [...$('lanes').children].length === rows.length && key === ordered ? rows.forEach((r, i) => { $('lanes').children[i].querySelector('span').textContent = metres(r.d); }) : $('lanes').replaceChildren(...rows.map(r => walkerRow(r.f, metres(r.d), r.me))); ordered = key; return rows.findIndex(r => r.me) + 1;
}
function together(mine, left) {
  const r = race, wait = r.at - (line ? line.now : Date.now()); if (wait > 0) { $('say').textContent = `${Math.ceil(wait / 1000)}…`; return 0; }
  if (!r.over && now.t >= LIFE - 0.001) { // the server ran it too, and its word goes
    r.over = now.t; r.mine = r.field[r.me].metres; const place = r.me + 1; $('say').textContent = place === 1 ? 'You win!' : `You came ${ordinal(place)}.`; $('lineup-title').textContent = place === 1 ? 'First!' : `${ordinal(place)} of ${r.field.length}`; $('lineup-note').textContent = r.field.some(f => !f.live && !f.ours) ? 'The ones marked “record” came off the leaderboard.' : ''; $('lanes').replaceChildren(...r.field.map((f, i) => walkerRow(f, metres(f.metres) + (f.live ? '' : f.ours ? ', ours' : ', record'), i === r.me))); $('again').hidden = false; $('invite').hidden = false; label();
  }
  if (!r.over) { const p = order(); $('say').textContent = now.start === null ? 'Go!' : `You’re ${ordinal(p)}. ${Math.max(1, Math.ceil(left))} second${Math.ceil(left) <= 1 ? '' : 's'} left.`; } else if (now.t > r.over + 4) { endRace(); play(champ); $('lineup-title').textContent = $('lineup-title').textContent; }
  return r.over ? r.mine : mine;
}

let table = { board: [], week: [] }, span = 'week', from = 'draw', looking = 'grass';
async function showBoard() {
  if (document.body.dataset.view !== 'board') { from = document.body.dataset.view; looking = world; } if (race) endRace(); unline(); view('board'); marks(); $('ranks').replaceChildren(); $('board-note').textContent = 'Looking it up…'; const on = looking;
  try { const d = await boards('first-steps', on, ''); if (on !== looking) return; table = d; ranks(); } catch (e) { $('board-note').textContent = e.message; }
}
const marks = () => { [...$('board-worlds').children].forEach(b => b.setAttribute('aria-pressed', b.id === 'board-' + looking)); $('span-week').setAttribute('aria-pressed', span === 'week'); $('span-all').setAttribute('aria-pressed', span === 'all'); };
function ranks() {
  marks(); const list = span === 'week' ? table.week : table.board; $('board-note').textContent = list.length ? '' : 'Nobody has walked here yet. Yours could be the first.';
  $('ranks').replaceChildren(...list.map(r => { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Race it'; b.setAttribute('aria-label', `Race ${r.name}’s creature`); b.onclick = () => { const o = meet(r.code); if (!o) return; rival = { ...o, name: r.name, world: looking, far: r.metres, told: false }; if (from === 'walk' && champ && !taught) { view('walk'); fit(); if (looking !== world) { setWorld(looking); train(champ.genes, 'ground'); } else { play(champ); schedule(); } toast(`${r.name}’s is ready when you are.`); } else { leave(); hint(); settle(); } }; return walkerRow(r, metres(r.metres), false, b); }));
}
for (const [id, w] of Object.entries(WORLDS)) { const b = document.createElement('button'); b.type = 'button'; b.id = 'board-' + id; b.textContent = w.name; b.onclick = () => { looking = id; showBoard(); }; $('board-worlds').append(b); }
$('tables').onclick = $('rank').onclick = showBoard; $('span-week').onclick = () => { span = 'week'; ranks(); }; $('span-all').onclick = () => { span = 'all'; ranks(); };
$('board-back').onclick = () => { if (from === 'walk' && now) { view('walk'); fit(); schedule(); } else { leave(); settle(); hint(); } };
$('tables').hidden = $('online').hidden = !SERVER;

// ---------------------------------------------------------------- begin
function fit() { const p = ($('panel').offsetParent ? $('panel') : $('lineup')).getBoundingClientRect(); stage.resize(p.height + (innerWidth <= 760 ? 34 : 40)); chart(); }
addEventListener('resize', () => { if (document.body.dataset.view === 'walk') fit(); else paint(); }); new ResizeObserver(() => { if (!live && document.body.dataset.view === 'draw') paint(); }).observe($('easel'));
const refit = new ResizeObserver(() => { if (document.body.dataset.view === 'walk') fit(); }); refit.observe($('panel')); refit.observe($('lineup'));      // the buttons can need another row
$('wake').onclick = () => start(); setWorld('grass'); settle(); requestAnimationFrame(loop);
const opened = () => { const inv = /^#room-([a-z0-9]{4,20})-([a-z]+)$/.exec(location.hash); if (inv && WORLDS[inv[2]]) { if (SERVER) { invited = { room: inv[1], world: inv[2] }; leave(); setWorld(inv[2]); $('hint').textContent = `You’re invited to a race on ${WORLDS[inv[2]].name.toLowerCase()}. Draw something and wake it up.`; } return; } const l = unpack(location.hash); if (!l || !buildBody(l.strokes)) return; if (strokes.length) keep(); rival = null; given = l.genes; mark = null; strokes = l.strokes; eyes = l.eyes; setWorld(l.world); settle(); start(l.genes); };
opened(); addEventListener('hashchange', opened);
document.fonts?.ready.then(() => { if (document.body.dataset.view === 'draw') paint(); });
window.firstSteps = { get now() { return now; }, get champ() { return champ; }, get tries() { return tries; }, get history() { return history; }, get showing() { return showing; }, get race() { return race; }, get rival() { return rival; }, play, calm, get body() { return body; }, get line() { return line; }, get placed() { return placed; } };
