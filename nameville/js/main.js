import { Globe, PAPERS } from './globe.js';
import { slug, words } from './letters.js';
import { play, stop, clink } from './tune.js';
import { Film, canFilm } from './film.js';

const $ = id => document.getElementById(id);
const canvas = $('view'), input = $('name'), framed = self !== top;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let globe;
try { globe = new Globe(canvas); } catch (e) {
  const p = document.createElement('p'); p.id = 'sorry'; p.textContent = 'This browser can’t draw in 3D right now. Turn on hardware acceleration, or try another browser.'; document.body.append(p); throw e;
}

const title = s => s.split('-').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
const linked = () => { let h = location.hash.slice(1, 200); try { h = decodeURIComponent(h); } catch {} return title(slug(h)); };        // spelled out, a name can be longer than what was typed
const fromLink = linked();
let name = fromLink || 'Ana';
input.value = name;
if (fromLink) { $('who').textContent = 'Someone built you a town'; $('note').textContent = 'Every letter of your name is a building. Shake it, then make one for somebody else.'; }

// ---------------------------------------------------------------- layout
const wide = () => innerWidth > 820 && innerWidth > innerHeight;
let film = null;
function fit() {
  if (film) return;
  const w = innerWidth, h = innerHeight;
  globe.resize(w, h, wide() ? { x: w * 0.235, y: 0, zoom: 1.02 } : { x: 0, y: h * 0.005, zoom: h < 700 ? 0.8 : 0.92 });
}
addEventListener('resize', () => { fit(); fitName(); });
// the field is also the headline, so shrink long names to fit
const ruler = document.createElement('canvas').getContext('2d');
function fitName() {
  input.style.fontSize = '';
  const st = getComputedStyle(input), size = parseFloat(st.fontSize); ruler.font = `700 ${size}px "Sansita Swashed", Georgia, serif`;
  const w = ruler.measureText(input.value + ' ').width, room = input.clientWidth;
  if (w > room) input.style.fontSize = Math.max(16, (size * room) / w) + 'px';
}

// ---------------------------------------------------------------- the name
let typing = 0;
function rename(now) {
  clearTimeout(typing);
  typing = setTimeout(() => {
    name = input.value;
    globe.setTown(name); stir(0.5);
    const s = slug(name); try { history.replaceState(null, '', s ? '#' + s : location.pathname + location.search); } catch { if (s) location.hash = s; }
    $('who').textContent = 'Whose town is this?';
    $('note').textContent = words(name).length ? 'Every letter is a building. Drag the globe to shake it.' : /[\p{L}\p{N}]/u.test(name) ? 'The builders only know A to Z and 0 to 9. Spell it that way and a town will go up.' : 'Type a name and a town will go up.';
  }, now ? 0 : 260);
}
input.addEventListener('input', () => { fitName(); rename(); });
$('ask').addEventListener('submit', e => { e.preventDefault(); input.blur(); rename(true); });
addEventListener('hashchange', () => { const n = linked(); if (n && slug(n) !== slug(input.value)) { input.value = n; fitName(); rename(true); } });

// ---------------------------------------------------------------- handling it
const hold = { on: false, x: 0, y: 0, tx: 0, ty: 0 };
const stir = k => { globe.snow.stir = Math.min(1.6, globe.snow.stir + k); };
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); canvas.classList.add('held'); Object.assign(hold, { on: true, id: e.pointerId, x: e.clientX, y: e.clientY }); input.blur(); });
canvas.addEventListener('pointermove', e => {
  if (!hold.on || e.pointerId !== hold.id) return;
  const u = 26 / Math.min(innerWidth, innerHeight), dx = e.clientX - hold.x, dy = e.clientY - hold.y; hold.x = e.clientX; hold.y = e.clientY;
  hold.tx = Math.max(-3.4, Math.min(3.4, hold.tx + dx * u * 0.42)); hold.ty = Math.max(-0.2, Math.min(3, hold.ty - dy * u * 0.42));
  globe.yawV += dx * u * 0.055;
});
const drop = e => { if (e.pointerId !== hold.id) return; hold.on = false; hold.tx = hold.ty = 0; canvas.classList.remove('held'); };
canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);

let shaking = 0;
function shake() { shaking = calm ? 0.25 : 1; if (calm) stir(1.2); }
$('shake').onclick = () => { shake(); askMotion(); };
addEventListener('keydown', e => { if (e.target === input || e.target.closest?.('button')) return; if (e.key === ' ') { e.preventDefault(); shake(); } if (e.key === 'ArrowLeft') globe.yawV -= 1.2; if (e.key === 'ArrowRight') globe.yawV += 1.2; });

// phones: shake the actual phone
let motion = false;
async function askMotion() {
  if (motion || !('DeviceMotionEvent' in window)) return; motion = true;
  try { if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission() !== 'granted') return; } catch { return; }
  let lx = 0, ly = 0;
  addEventListener('devicemotion', e => { const a = e.accelerationIncludingGravity; if (!a || a.x == null) return; const jx = (a.x - lx) / 40, jy = (a.y - ly) / 40; lx = a.x; ly = a.y; if (Math.hypot(jx, jy) > 0.12) { globe.snow.push(0, jx, jy); globe.off.vx += jx * 6; } });
}

// iPhones insist on being asked, and only after a tap. Everything else can just start
if (window.DeviceMotionEvent && !DeviceMotionEvent.requestPermission) askMotion();

function physics(dt) {
  const o = globe.off;
  let tx = hold.tx, ty = hold.ty;
  if (shaking > 0) { shaking -= dt * 0.85; const k = Math.sin(Math.min(1, Math.max(0, shaking)) * Math.PI); stir(dt * 2.6 * k); tx += Math.sin(globe.t * 21) * 1.5 * k; ty += Math.abs(Math.cos(globe.t * 17)) * 1.1 * k; }
  const n = 4, h = dt / n;
  for (let i = 0; i < n; i++) {
    const ax = (tx - o.x) * 190 - o.vx * 17, ay = (ty - o.y) * 190 - o.vy * 17;
    o.vx += ax * h; o.vy += ay * h; o.x += o.vx * h; o.y += o.vy * h;
    if (o.y < 0) { if (o.vy < -2.5) clink(-o.vy / 9); o.y = 0; o.vy *= -0.12; }
    const jolt = Math.hypot(ax, ay); if (jolt > 60) globe.snow.push(0, (ax / 1500) * h * 60, (ay / 1500) * h * 60);
  }
  o.tilt += ((-o.vx * 0.012) - o.tilt) * Math.min(1, dt * 9);
  const before = globe.yaw;
  if (!hold.on) { const home = Math.round(globe.yaw / (Math.PI * 2)) * Math.PI * 2 + (calm ? 0 : Math.sin(globe.t * 0.23) * 0.16); globe.yawV += (home - globe.yaw) * dt * 1.5; }
  globe.yawV *= Math.exp(-dt * 2.4); globe.yaw += globe.yawV * dt;
  globe.snow.push((globe.yaw - before) * 0.16, 0, 0);
}

// ---------------------------------------------------------------- buttons
let toastT = 0;
const toast = t => { $('toast').textContent = t; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').textContent = ''; }, 3200); };
let tuneT = 0;
$('tune').onclick = () => {
  if (tuneT) { stop(); clearTimeout(tuneT); tuneT = 0; $('tune').textContent = 'Play its tune'; return; }
  let s = 0; try { s = play(name); } catch { return toast('Sound is not available here.'); }
  if (!s) return toast('It needs a name first.');
  $('tune').textContent = 'Stop the tune'; tuneT = setTimeout(() => { tuneT = 0; $('tune').textContent = 'Play its tune'; }, s * 1000 + 600);
};
$('time').onclick = () => { const day = globe.mode === 'night'; globe.setMode(day ? 'day' : 'night'); $('time').textContent = day ? 'Night-time' : 'Daytime'; };
PAPERS.forEach((p, i) => { const b = document.createElement('button'); b.type = 'button'; b.id = 'paper-' + p.name.toLowerCase(); b.setAttribute('aria-label', p.name + ' paper'); b.innerHTML = `<i style="--c:${p.paper}"></i>`; b.onclick = () => wrap(i); $('papers').append(b); });
function wrap(i) {
  const p = PAPERS[i], s = document.documentElement.style; globe.setPaper(i);
  s.setProperty('--paper', p.paper); s.setProperty('--ink', p.ink); s.setProperty('--base', p.base);
  [...$('papers').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  try { localStorage.setItem('nameville-paper', i); } catch {}
}
$('link').onclick = async () => { const s = slug(name); if (!s) return toast('It needs a name first.'); try { await navigator.clipboard.writeText(location.href.split('#')[0] + '#' + s); toast('Link copied. Send it to them.'); } catch { toast('Copying is blocked here.'); } };
if (framed) $('link').hidden = true;     // inside claude.ai the page's own Share button does this
let saver = null;
if (framed) { $('save').hidden = $('film').hidden = true; window.claude?.use?.('downloads').then(d => { saver = d; $('save').hidden = !d; $('film').hidden = !d || !canFilm(); }).catch(() => {}); } else $('film').hidden = !canFilm();
$('save').onclick = async () => {
  await hand(await fetchData(globe.picture()), `${slug(name) || 'nameville'}.png`);
};
async function hand(blob, filename) {
  if (saver) { try { await saver.save({ filename, data: blob }); toast('Saved.'); } catch { toast('Not saved.'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Saved as ' + filename);
}
let filming = false;
$('film').onclick = async () => {
  if (film) return film.cancel(); if (filming) return; if (!words(name).length) return toast('It needs a name first.');
  const b = $('film'), lock = on => { input.disabled = on; for (const x of document.querySelectorAll('#tools button')) if (x !== b) x.disabled = on; canvas.style.objectFit = on ? 'contain' : ''; canvas.style.objectPosition = on && wide() ? '100% 50%' : ''; };
  filming = true; if (tuneT) $('tune').click(); lock(true); b.textContent = 'Setting up…'; await document.fonts.ready; stir(1.1); let v = null;
  try { film = new Film(globe, input.value.trim(), getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#fff1d8', name); toast('Filming. Keep this page in front, and listen.'); v = await film.done; }
  catch (e) { stop(); toast(e.message === 'cancelled' ? 'Stopped filming.' : 'This browser couldn’t film it. Save a picture instead.'); }
  film = null; lock(false); fit(); b.textContent = 'Save a video'; b.disabled = true; if (v) await hand(v, `${slug(name)}.${v.type.includes('mp4') ? 'mp4' : 'webm'}`); b.disabled = false; filming = false;
};
document.addEventListener('visibilitychange', () => { if (document.hidden) film?.cancel(); });
function fetchData(url) { const [h, b] = url.split(','), s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Blob([u], { type: h.match(/:(.*?);/)[1] }); }

// ---------------------------------------------------------------- go
let saved = 0; try { saved = +localStorage.getItem('nameville-paper') || 0; } catch {}
fit(); fitName(); wrap(PAPERS[saved] ? saved : 0); globe.setTown(name); stir(fromLink ? 1.1 : 0.55);
document.fonts?.load?.('700 100px "Sansita Swashed"').then(() => { globe.plaque(name, globe.town.plan); fitName(); }).catch(() => {});
let last = 0;
function loop(t) { requestAnimationFrame(loop); const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016); last = t; physics(dt); globe.frame(dt); if (film) { if (film.roll()) shake(); $('film').textContent = `Stop (${Math.min(99, Math.round((film.t / film.long) * 100))}%)`; } }
requestAnimationFrame(loop);
window.nameville = { globe, shake, physics, get film() { return film; } };
