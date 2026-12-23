import { GAMES } from './games.js';
import { compile } from './lang.js';
import { Machine, SIZE } from './machine.js';
import { PALETTE } from './ops.js';
import { FONT } from './font.js';
import { pack, unpack } from './card.js';
import { printCard, sheet, CARD } from './print.js';
import { Camera, fromPhoto } from './scanner.js';
import { speaker } from './speaker.js';

const $ = id => document.getElementById(id);
const framed = self !== top, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// on a real website, printed cards carry its address, so any phone camera opens them
const SITE = !framed && location.protocol === 'https:' ? (location.origin + location.pathname).replace(/index\.html$/, '') : '';
const say = t => { $('say').textContent = t; };

// ---------------------------------------------------------------- the screen
const lcd = $('lcd'), lg = lcd.getContext('2d'), img = lg.createImageData(SIZE, SIZE), px = new Uint32Array(img.data.buffer);
const RGBA = PALETTE.map(c => (255 << 24) | (parseInt(c.slice(5, 7), 16) << 16) | (parseInt(c.slice(3, 5), 16) << 8) | parseInt(c.slice(1, 3), 16));
function show(buf, ox = 0, oy = 0) { for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const sx = x + ox, sy = y + oy; px[y * SIZE + x] = RGBA[sx >= 0 && sy >= 0 && sx < SIZE && sy < SIZE ? buf[sy * SIZE + sx] : 0]; } lg.putImageData(img, 0, 0); }

// a spare machine to draw system screens with
const sys = Object.create(Machine.prototype); sys.screen = new Uint8Array(SIZE * SIZE);
const center = (s, y, c) => sys.print(s, 64 - (s.length * 4 - 1) / 2, y, c);
const big = (s, y, c) => { const w = s.length * 8 - 2; [...s.toUpperCase()].forEach((ch, k) => { const f = FONT[ch]; if (f) for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if ((f >> (14 - j * 3 - i)) & 1) sys.rect(64 - w / 2 + k * 8 + i * 2, y + j * 2, 2, 2, c); }); };

// ---------------------------------------------------------------- running
let mode = 'idle', game = null, clock = 0, keys = 0, cur = null, paused = false, best = 0, bestKey = '';
const camera = new Camera();

function idle() {
  sys.screen.fill(13);
  for (let k = 0; k < 9; k++) { const y = ((k * 37 + clock * 0.4) % 160) - 16; sys.rect((k * 29) % 128, y, 10, 14, 12); sys.rect(((k * 29) % 128) + 1, y + 1, 3, 12, [5, 7, 11, 6, 9][k % 5]); }
  sys.rect(0, 34, 128, 60, 13); big('INSERT', 40, 4); big('PAPER', 56, 7);
  if (clock % 60 < 40) center('PICK A CARD', 84, 3);
  show(sys.screen);
}
let boot = null;
function booting() {
  const { code, bytes, title } = boot, n = Math.min(1, (clock - boot.at) / (calm ? 20 : 85)), q = 78 / code.size;
  sys.screen.fill(0);
  const seen = Math.floor(n * code.size);
  for (let y = 0; y < 78; y++) for (let x = 0; x < 78; x++) { const cy = Math.floor(y / q), on = code.get(Math.floor(x / q), cy); if (on) sys.dot(25 + x, 12 + y, cy < seen ? 8 : 1); }
  sys.rect(21, 12 + n * 78, 86, 1, 4);
  center(n < 1 ? `READING ${Math.floor(n * bytes.length)} BYTES` : title, 100, n < 1 ? 3 : 7);
  sys.rect(24, 112, 80, 3, 1); sys.rect(24, 112, 80 * n, 3, 8);
  show(sys.screen);
  if (clock % 3 === 0 && n < 1) speaker.beep(70 + ((bytes[Math.floor(n * bytes.length)] || 0) % 24), 0.02, 0, 0.35);
  if (clock - boot.at > (calm ? 40 : 115)) { mode = 'play'; game.reset(); }
}
function scanning() {
  if (camera.peek(sys.screen, SIZE)) { const s = 10, e = 118, c = clock % 30 < 20 ? 7 : 6; for (const [x, y, dx, dy] of [[s, s, 1, 1], [e, s, -1, 1], [s, e, 1, -1], [e, e, -1, -1]]) { sys.rect(Math.min(x, x + dx * 14), y, 14, 2, c); sys.rect(x, Math.min(y, y + dy * 14), 2, 14, c); } sys.rect(0, 119, 128, 9, 0); center('HOLD THE CARD CLOSE', 121, 7); }
  else { sys.screen.fill(0); center('WAKING THE CAMERA', 60, 7); }
  show(sys.screen);
}
function playing() {
  if (paused) return;
  if (game.over || game.halted) {
    if (!game.ended) { game.ended = clock; if (!game.halted && game.score > best) { best = game.score; game.record = best > 0; try { localStorage.setItem(bestKey, best); } catch {} } }
    const t = clock - game.ended; if (t < 25) return;
    sys.screen.set(game.screen); sys.rect(20, 38, 88, 52, 0); sys.rect(21, 39, 86, 50, 13);
    if (game.halted) { center('THIS GAME STOPPED', 50, 7); const w = game.halted.toUpperCase().split(' '); let l = '', y = 62; for (const x of w) { if ((l + ' ' + x).length > 20) { center(l, y, 3); y += 8; l = x; } else l = l ? l + ' ' + x : x; } center(l, y, 3); }
    else { big('OVER', 45, 4); center(`SCORE ${Math.floor(game.score)}`, 61, 7); center(game.record ? 'A NEW BEST!' : `BEST ${Math.floor(best)}`, 69, game.record ? 8 : 3); if (clock % 50 < 34) center('FIRE TO PLAY AGAIN', 80, 4); }
    show(sys.screen);
    if (t > 35 && keys & 16 && !game.wasFire) { game.reset(); game.ended = 0; game.record = false; game.held = keys; }
    game.wasFire = keys & 16; return;
  }
  game.wasFire = 16;
  game.frame(keys); speaker.play(game.sounds); show(game.screen, ...game.offset);
}

let last = 0, bank = 0, look = 0;
function loop(t) {
  requestAnimationFrame(loop);
  bank = Math.min(100, bank + (last ? t - last : 16)); last = t;
  while (bank >= 1000 / 60) { bank -= 1000 / 60; clock++; if (mode === 'idle') { if (clock % 2) idle(); } else if (mode === 'boot') booting(); else if (mode === 'scan') { if (clock % 3 === 0) scanning(); } else playing(); }
  if (mode === 'scan' && t - look > 110) { look = t; camera.look().then(s => { if (s && mode === 'scan') found(s); }); }
}

// ---------------------------------------------------------------- cards in the slot
async function insert(card) {
  speaker.wake(); stopScan();
  let m; try { m = new Machine(card.bytes, (Math.random() * 1e9) | 0); } catch (e) { say(e.message); return; }
  game = m; cur = card; boot = { code: card.canvas.code, bytes: card.bytes, title: card.title.toUpperCase(), at: clock }; mode = 'boot'; paused = false;
  bestKey = 'paper-arcade:' + card.canvas.text.slice(3, 40); try { best = +localStorage.getItem(bestKey) || 0; } catch { best = 0; }
  const c = document.createElement('canvas'); c.width = CARD.w / 2; c.height = CARD.h / 2; c.getContext('2d').drawImage(card.canvas, 0, 0, c.width, c.height);
  $('inserted').replaceChildren(c);
  if (!calm) c.animate([{ translate: '0 -120%' }, { translate: '0 0' }], { duration: 320, easing: 'cubic-bezier(.3,0,.6,1)' });
  speaker.slot(); $('eject').disabled = false;
  document.querySelectorAll('.card').forEach(b => b.classList.toggle('used', b.card === card));
  say(`${card.title}. ${card.how || 'Arrow keys and space.'}`); lcd.focus({ preventScroll: true });
  if (innerWidth <= 780) $('console').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
}
function eject() { stopScan(); mode = 'idle'; game = null; cur = null; $('inserted').replaceChildren(); $('eject').disabled = true; say(''); document.querySelectorAll('.used').forEach(b => b.classList.remove('used')); speaker.slot(); }
const back = e => { if (e.detail && mode !== 'idle') lcd.focus({ preventScroll: true }); };      // a mouse click shouldn't take the space bar away from the game
$('eject').onclick = eject; $('eject').disabled = true;

async function found(text) {
  try {
    const bytes = await unpack(text), m = new Machine(bytes), known = cards.find(c => c.bytes.length === bytes.length && c.bytes.every((b, i) => b === bytes[i]));
    const card = known || { bytes, title: m.title, how: '', inks: ['#5b3fd6', '#ffb13b'] }; card.canvas ||= await printCard(card, SITE);
    speaker.beep(76, 0.07); speaker.beep(83, 0.12, 0.08); if (!known) lay(card); insert(card);
  } catch (e) { say(e.message); }
}

// ---------------------------------------------------------------- cards on the table
const cards = [];
function lay(card) {
  cards.push(card); const b = document.createElement('button'); b.type = 'button'; b.className = 'card'; b.id = 'card-' + cards.length; b.card = card; b.setAttribute('aria-label', `Play ${card.title}`); b.style.setProperty('--r', [-1.6, 1.1, 0.7, -1.2, 1.7, -0.6][cards.length % 6] + 'deg'); b.append(card.canvas); $('cards').append(b);
  let from = null, ghost = null, moved = false;
  b.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return; from = { x: e.clientX, y: e.clientY }; moved = false; b.setPointerCapture(e.pointerId); });
  b.addEventListener('pointermove', e => {
    if (!from) return; if (!e.buttons) return end(e); const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (!ghost && Math.hypot(dx, dy) > 8) { const r = b.getBoundingClientRect(); ghost = b.cloneNode(false); ghost.removeAttribute('id'); const c = document.createElement('canvas'); c.width = 600; c.height = 384; c.getContext('2d').drawImage(card.canvas, 0, 0, 600, 384); ghost.append(c); ghost.classList.add('fly'); ghost.style.cssText += `left:${r.left}px;top:${r.top}px;width:${r.width}px;`; document.body.append(ghost); b.style.opacity = 0.25; moved = true; }
    if (ghost) ghost.style.translate = `${dx}px ${dy}px`;
  });
  const end = e => {     // also when the button came up somewhere we couldn't see
    if (ghost) { const r = $('console').getBoundingClientRect(); if (e.type === 'pointerup' && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top - 40 && e.clientY < r.bottom) insert(card); ghost.remove(); ghost = null; b.style.opacity = ''; } from = null; };
  b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
  b.addEventListener('click', () => { if (moved) { moved = false; return; } toss(b, card); });
}
function toss(b, card) {
  if (calm || innerWidth <= 780) return insert(card);
  speaker.wake();
  const r = b.getBoundingClientRect(), s = $('slot').getBoundingClientRect(), f = b.cloneNode(false); f.removeAttribute('id'); const c = document.createElement('canvas'); c.width = 600; c.height = 384; c.getContext('2d').drawImage(card.canvas, 0, 0, 600, 384); f.append(c); f.classList.add('fly'); f.style.cssText += `left:${r.left}px;top:${r.top}px;width:${r.width}px;rotate:0deg`; document.body.append(f);
  const k = (s.width * 0.78) / r.width;
  f.animate([{ transform: 'none' }, { transform: `translate(${s.left + s.width / 2 - r.left - r.width / 2}px, ${s.top - r.top - r.height * 0.55}px) scale(${k}) rotate(-3deg)` }], { duration: 380, easing: 'cubic-bezier(.4,0,.2,1)' }).finished.finally(() => { f.remove(); insert(card); });
}

// ---------------------------------------------------------------- reading paper
async function startScan() {
  speaker.wake(); if (mode === 'scan') { stopScan(); mode = 'idle'; say(''); return; }
  if (game) eject(); mode = 'scan'; say('Hold a card up to the camera. Fill the frame with the square.'); $('scan').textContent = 'Stop the camera';
  if (innerWidth <= 780) $('console').scrollIntoView({ behavior: 'smooth' });
  try { await camera.start(); } catch (e) { if (e.name === 'TooLate') return; stopScan(); mode = 'idle'; say(e.name === 'NotFoundError' ? 'No camera here. Take a photo of the card and open that instead.' : 'The camera isn’t available here. Take a photo of the card and open that instead.'); }
}
function stopScan() { camera.stop(); $('scan').textContent = 'Scan a card'; }
$('scan').onclick = startScan;
if (framed) { $('scan').hidden = true; $('photo').textContent = 'Scan a photo of a card'; $('photo').style.background = 'var(--yellow)'; if (matchMedia('(pointer: coarse)').matches) $('file').setAttribute('capture', 'environment'); }
$('photo').onclick = () => $('file').click();
async function openPhoto(f) { if (!f) return; if (!f.type.startsWith('image/')) return say('That isn’t a picture.'); say('Looking for a card…'); speaker.wake(); try { const t = await fromPhoto(f); if (t) await found(t); else say('No card found in that picture. Try one that’s straighter, closer and in focus.'); } catch { say('That picture wouldn’t open.'); } }
$('file').onchange = e => { openPhoto(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); openPhoto(e.dataTransfer.files[0]); });
addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])][0]; if (f) openPhoto(f); });

// ---------------------------------------------------------------- saving
let saver = null; if (framed) { $('print').hidden = $('keep').hidden = true; window.claude?.use?.('downloads').then(d => { saver = d; $('print').hidden = $('keep').hidden = !d; $('print').textContent = 'Save cards to print'; }).catch(() => {}); }
function save(canvas, filename) { return new Promise(r => canvas.toBlob(async blob => { if (saver) { try { await saver.save({ filename, data: blob }); r(true); } catch { r(false); } return; } const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); r(true); }, 'image/png')); }
$('print').onclick = async () => { say('Laying out the page…'); const all = cards.map(c => c.canvas), pages = Math.ceil(all.length / 8); let ok = true; for (let i = 0; i < pages && ok; i++) ok = await save(sheet(all.slice(i * 8, i * 8 + 8)), `paper-arcade-cards${i ? '-' + (i + 1) : ''}.png`); say(ok ? `Saved${pages > 1 ? ` ${pages} pages` : ''}. Print ${pages > 1 ? 'them' : 'it'} at full size on thick paper and cut along the dashes.` : 'Not saved.'); };

// ---------------------------------------------------------------- writing
const INKS = [['#2b3fd6', '#ff8a2b'], ['#ff3f6e', '#35b8d0'], ['#00838a', '#ffd93b'], ['#a455e0', '#a6e05a'], ['#14122b', '#ff48b0'], ['#e5322d', '#ffb8a0']];
const STARTER = `title "Star Catcher"
sprite star "...X.... ..XXX... XXXXXXX. .XXXXX.. .XX.XX.. .X...X.. ........ ........"
sprite cart "X......X X......X XX....XX XXXXXXXX .XXXXXX. .XXXXXX. ..X..X.. .XX..XX."

var x = 60, sx = 30, sy = 0, speed = 1

start { x = 60  sy = 0  speed = 1 }

frame {
  if left  { x -= 2.5 }
  if right { x += 2.5 }
  x = min(max(x, 0), 120)

  sy += speed
  if sy > 108 and abs(sx - x) < 9 {
    score += 1  speed += 0.08
    beep 72 + score % 12, 5
    sy = -8  sx = rnd(120)
  }
  if sy > 124 { noise 20  shake 6  over }

  cls indigo
  for k = 0 to 20 { dot (k * 37) % 128, (k * 53 + time / 3) % 128, silver }
  rect 0, 124, 128, 4, green
  spr star, sx, sy, yellow
  spr cart, x, 116, white
  num score, 3, 3, white
}
`;
let draft = null, inks = INKS[0], typing = 0;
const code = $('code'); let kept = null; try { kept = localStorage.getItem('paper-arcade-draft'); } catch {}
code.value = kept || STARTER;
INKS.forEach((k, i) => { const b = document.createElement('button'); b.type = 'button'; b.id = 'ink-' + i; b.style.cssText = `--a:${k[0]};--b:${k[1]}`; b.setAttribute('aria-label', `Inks ${i + 1}`); b.setAttribute('aria-pressed', !i); b.onclick = () => { inks = k; [...$('inks').children].forEach(x => x.setAttribute('aria-pressed', x === b)); proof(); }; $('inks').append(b); });
let turn = 0;
async function proof() {
  const me = ++turn, st = $('status');
  try {
    const c = compile(code.value), card = { bytes: c.bytes, title: c.title, how: $('how').value, inks }; card.canvas = await printCard(card, SITE); if (me !== turn) return;
    if (!card.canvas) { draft = null; st.className = 'bad'; st.textContent = `${c.bytes.length} bytes. That’s too much for one card, so try to lose some.`; return; }
    draft = card; $('live').replaceChildren(card.canvas); st.className = ''; st.textContent = `${code.value.length} characters of code became ${c.bytes.length} bytes. The square is ${card.canvas.code.size} dots wide.`;
  } catch (e) { if (me !== turn) return; draft = null; st.className = 'bad'; st.textContent = e.message; }
}
code.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { try { localStorage.setItem('paper-arcade-draft', code.value); } catch {} proof(); }, 220); });
$('how').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(proof, 220); });
code.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('run').click(); } if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); code.setRangeText('  ', code.selectionStart, code.selectionEnd, 'end'); } if (e.key === 'Escape') code.blur(); });
$('run').onclick = async () => { await proof(); if (draft) insert(draft); };
$('keep').onclick = async () => { await proof(); if (draft) say(await save(draft.canvas, draft.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-card.png') ? 'Saved your card. Print it, or open the picture here to play it.' : 'Not saved.'); };
const bench = on => { $('bench').hidden = !on; $('cards').hidden = on; $('cards').style.display = on ? 'none' : ''; $('write').textContent = on ? 'Back to the cards' : 'Write your own'; if (on) proof(); };
$('write').onclick = () => bench($('bench').hidden); $('done').onclick = () => bench(false);

// ---------------------------------------------------------------- hands
const MAP = { ArrowLeft: 1, a: 1, ArrowRight: 2, d: 2, ArrowUp: 4, w: 4, ArrowDown: 8, s: 8, ' ': 16, z: 16, x: 16, Enter: 16 };
const inField = e => /^(TEXTAREA|INPUT|SUMMARY)$/.test(e.target.tagName) || (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter'));
const press = (bit, on) => { keys = on ? keys | bit : keys & ~bit; document.querySelectorAll('[data-key]').forEach(b => b.classList.toggle('on', !!(keys & +b.dataset.key))); };
addEventListener('keydown', e => { if (inField(e) || e.ctrlKey || e.metaKey) return; const b = MAP[e.key] || MAP[e.key.toLowerCase()]; if (b && game) { e.preventDefault(); speaker.wake(); press(b, true); } else if (e.key === 'p' && mode === 'play') { paused = !paused; say(paused ? 'Paused. Press P to carry on.' : ''); } else if (e.key === 'Escape' && mode !== 'idle') eject(); });
addEventListener('keyup', e => { const b = MAP[e.key] || MAP[e.key.toLowerCase()]; if (b) press(b, false); });
addEventListener('blur', () => { keys = 0; press(0, false); });
// thumbs may slide from one direction to another without lifting
const touching = new Map();
$('pads').addEventListener('pointerdown', e => { const b = e.target.closest('[data-key]'); if (!b) return; e.preventDefault(); speaker.wake(); $('pads').setPointerCapture(e.pointerId); touching.set(e.pointerId, +b.dataset.key); press(+b.dataset.key, true); });
$('pads').addEventListener('pointermove', e => { if (!touching.has(e.pointerId)) return; const b = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-key]'), was = touching.get(e.pointerId), now = b ? +b.dataset.key : was; if (now !== was) { press(was, false); press(now, true); touching.set(e.pointerId, now); } });
const lift = e => { if (touching.has(e.pointerId)) { press(touching.get(e.pointerId), false); touching.delete(e.pointerId); } };
$('pads').addEventListener('pointerup', lift); $('pads').addEventListener('pointercancel', lift);
$('mute').onclick = e => { back(e); speaker.on = !speaker.on; $('mute').textContent = speaker.on ? 'Sound on' : 'Sound off'; $('mute').setAttribute('aria-pressed', !speaker.on); };

// ---------------------------------------------------------------- open the box
requestAnimationFrame(loop);
(async () => {
  // WebKit can get here before the fonts' style sheet does, and a font it hasn't heard of counts as loaded
  const settled = document.readyState === 'complete' ? Promise.resolve() : new Promise(r => addEventListener('load', r, { once: true }));
  try { await Promise.race([settled.then(() => Promise.all(['400 40px "Dela Gothic One"', '700 29px "M PLUS Rounded 1c"'].map(f => document.fonts.load(f, 'Aa')))), new Promise(r => setTimeout(r, 2500))]); } catch {}
  for (const g of GAMES) { const c = compile(g.source), card = { ...g, title: c.title, bytes: c.bytes }; card.canvas = await printCard(card, SITE); lay(card); }
  if (location.hash.length > 8) found(location.href);
})();
addEventListener('hashchange', () => { if (location.hash.length > 8) found(location.href); });
// on a website of its own it can be installed, and keeps working with no connection
if (!framed && 'serviceWorker' in navigator && location.protocol === 'https:') {      // not on localhost, where files change under you
  for (const [rel, href] of [['manifest', 'manifest.webmanifest'], ['apple-touch-icon', 'icons/180.png']]) document.head.append(Object.assign(document.createElement('link'), { rel, href }));
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(async () => {
    // the typefaces arrived before the worker did, so pass them by it once
    await document.fonts.ready; await new Promise(r => setTimeout(r, 500));
    for (const f of performance.getEntriesByType('resource')) if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(f.name)) fetch(f.name).catch(() => {});
  }).catch(() => {});
}
window.paperArcade = { cards, insert, get game() { return game; }, get mode() { return mode; }, camera, sheet };
