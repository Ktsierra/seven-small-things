import { read, year, pack, unpack, sample, today } from './data.js';
import { knit, day, ROWS } from './chart.js';
import { YARNS } from './wool.js';
import { Sweater, SHAPE } from './sweater.js';
import { label } from './label.js';
import { picture, chart, movie, film } from './paper.js';

const $ = id => document.getElementById(id), cv = $('sweater'), g = cv.getContext('2d');
const framed = self !== top, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let y = sample(), yarn = 0, whose = 'sample',     // or 'mine', or 'theirs'
   pattern = null, s = null, scale = 1;

// ---------------------------------------------------------------- knitting
let rows = 0, knitting = false, at = -1; const tip = $('tip');
function room() { const r = $('rack').getBoundingClientRect(), tall = getComputedStyle($('rack')).minHeight !== '0px'; return Math.max(1.4, Math.min(r.width / SHAPE.w, tall ? r.height / SHAPE.h : 99, 7.4)); }
function build(again) {
  const u = room(); scale = Math.min(3, Math.max(1, devicePixelRatio || 1)); s = new Sweater(pattern, YARNS[yarn], u, scale); cv.width = s.W; cv.height = s.Hh; cv.style.width = s.W / scale + 'px'; cv.style.height = s.Hh / scale + 'px'; cv.style.transformOrigin = `50% ${(12 / SHAPE.h) * 100}%`;
  if (again && !calm) { rows = 0; knitting = true; } else { rows = ROWS; knitting = false; s.knit(ROWS); s.draw(g); }
}
const LEAD = { sample: () => 'Your year in git, knitted into a Christmas sweater, with every motif made from real numbers. This one is a sample.', mine: () => 'Your year in git, knitted into a Christmas sweater. Every motif on it is real data.', theirs: () => `${y.who || 'Somebody'}’s year in git, knitted into a Christmas sweater. Every motif on it is real data.` };
function wear(next, own) {
  y = next; whose = own; pattern = knit(y); $('lead').textContent = LEAD[whose](); at = -1; tip.hidden = true; label(y, $('label')); cv.setAttribute('aria-label', `A knitted sweater showing ${y.total} commits, twelve trees for the months, the year’s squares, seven reindeer for the weekdays and ${pattern.marks.stripes} stripes on each sleeve. Use the arrow keys to read them.`);
  build(true); spin += 0.02;
}
function dye(i) { yarn = i; const t = YARNS[i], d = document.documentElement.style; d.setProperty('--wall', t.wall); d.setProperty('--thread', t.c[0]); [...$('yarns').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i)); }
YARNS.forEach((t, i) => { const b = document.createElement('button'); b.type = 'button'; b.id = 'yarn-' + t.name.toLowerCase(); b.setAttribute('aria-label', t.name + ' wool'); b.style.cssText = `--a:${t.c[0]};--b:${t.c[1]};--c:${t.c[8]}`; b.onclick = () => { dye(i); build(false); keepOwn(); spin += 0.012; }; $('yarns').append(b); });

// ---------------------------------------------------------------- hanging about
let angle = 0, spin = 0, last = 0;
function loop(t) {
  requestAnimationFrame(loop); const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016); last = t;
  if (knitting) { rows += dt * 52; const done = s.knit(rows); s.draw(g); if (done) { knitting = false; spin += 0.03; } }
  if (!calm) { spin += (-angle * 14 - spin * 0.9) * dt; angle += spin * dt * 6; if (Math.abs(angle) + Math.abs(spin) > 1e-4) cv.style.transform = `rotate(${angle.toFixed(4)}rad)`; }
}
const say = (n, cx, cy) => { tip.hidden = !n; if (!n) return; tip.textContent = n; const b = tip.getBoundingClientRect(); tip.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, cx - b.width / 2)) + 'px'; tip.style.top = Math.max(8, cy - b.height - 18) + 'px'; };
function point(e) {
  const r = cv.parentElement.getBoundingClientRect(), w = cv.width / scale, h = cv.height / scale, ox = r.left + r.width / 2, oy = r.top + (r.height - h) / 2 + (12 / SHAPE.h) * h, dx = e.clientX - ox, dy = e.clientY - oy, x = dx * Math.cos(-angle) - dy * Math.sin(-angle), z = dx * Math.sin(-angle) + dy * Math.cos(-angle);
  const n = knitting ? null : s.at((x + w / 2) * scale, (z + (12 / SHAPE.h) * h) * scale); say(n, e.clientX, e.clientY);
}
let px = null; cv.addEventListener('pointermove', e => { point(e); if (px !== null && !calm) spin += Math.max(-0.006, Math.min(0.006, (e.clientX - px) * -0.00016)); px = e.clientX; }); cv.addEventListener('pointerdown', point); cv.addEventListener('pointerleave', e => { px = null; if (e.pointerType === 'mouse') tip.hidden = true; }); addEventListener('pointerdown', e => { if (e.target !== cv) tip.hidden = true; });
// the same for the keyboard: walk along the trees, the number, the reindeer and the sleeve
cv.addEventListener('keydown', e => {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (e.key === 'Escape') { tip.hidden = true; return; } if (!by || knitting) return; e.preventDefault();
  const m = pattern.marks, stops = [...Array.from({ length: 12 }, (_, i) => [i * 9 + 4, m.trees + 8]), [54, m.total + 8], [54, m.year + 9, `${y.active} of ${y.days.length} days had commits. The best was ${day(y.best.date)}, with ${y.best.n}`], ...Array.from({ length: 7 }, (_, i) => [i * 15 + 8, m.deer + 8]), [8, m.flakes + 5], [-1, 70, pattern.right.notes[0]]];
  at = (at + by + stops.length) % stops.length; const [x, r, t] = stops[at], [sx, sy] = s.spot(x < 0 ? -14 : x, r), b = cv.getBoundingClientRect(); say(t || pattern.body.notes[r * 108 + x], b.left + (sx / cv.width) * b.width, b.top + (sy / cv.height) * b.height);
}); cv.addEventListener('blur', () => { tip.hidden = true; }); addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });

// ---------------------------------------------------------------- whose commits
const ask = $('ask'), wrong = t => { $('wrong').textContent = t; };
$('mine').onclick = () => { wrong(''); ask.showModal(); (framed ? $('log') : $('who')).focus(); };
$('hub').hidden = framed;            // inside claude.ai the page can't reach other sites, so there it's paste only
const OWN = 'ugly-commits-mine', keepOwn = () => { if (framed || whose !== 'mine') return; const h = '#' + pack(y, yarn); try { history.replaceState(null, '', location.pathname + h); localStorage.setItem(OWN, h); } catch {} };
let asking = null; ask.addEventListener('close', () => { asking?.abort(); asking = null; });
const put = next => { asking = null; ask.close(); wear(next, 'mine'); keepOwn(); if (innerWidth <= 820) $('rack').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); };
async function fetchHub() {
  const who = $('who').value.trim().replace(/^@|^https?:\/\/github\.com\//g, '').replace(/\/.*$/, ''); if (!/^[A-Za-z0-9-]{1,39}$/.test(who)) return wrong('That doesn’t look like a GitHub name.');
  $('fetch').disabled = true; wrong(''); const me = asking = new AbortController();
  try { const r = await fetch(`https://github-contributions-api.jogruber.de/v4/${who}?y=last`, { signal: me.signal }); if (r.status === 404) return wrong(`GitHub doesn’t know anybody called ${who}.`); if (!r.ok) throw 0; const n = read(await r.text()); if (me.signal.aborted) return; if (!n.size) return wrong(`${who} has no public contributions this year. Try pasting a log instead.`); put(year(n, today(), who)); }
  catch { if (!me.signal.aborted) wrong('Couldn’t reach the service. Try again in a minute, or paste a log instead.'); } finally { $('fetch').disabled = false; }
}
$('fetch').onclick = fetchHub; $('who').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fetchHub(); } });
$('paste').onclick = () => { let n; try { n = read($('log').value); } catch { n = new Map(); } if (!n.size) return wrong('No dates in there. It should look like 2026-12-18, one on each line.'); const next = year(n, today()); if (!next.total) return wrong('Those are all more than a year old.'); put(next); };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('cmd').value); $('copy').textContent = 'Copied'; } catch { $('cmd').select(); $('copy').textContent = 'Selected'; } setTimeout(() => { $('copy').textContent = 'Copy'; }, 2000); };

// ---------------------------------------------------------------- keeping it
let toastT = 0; const toast = t => { $('toast').textContent = t; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').textContent = ''; }, 4000); };
let saver = null; $('film').hidden = !film(); if (framed) { $('save').hidden = $('film').hidden = $('chart').hidden = $('link').hidden = true; window.claude?.use?.('downloads').then(d => { saver = d; $('save').hidden = $('chart').hidden = !d; $('film').hidden = !d || !film(); }).catch(() => {}); }
async function keep(make, filename, done) {
  toast('Just a moment…'); await new Promise(r => setTimeout(r, 40)); await document.fonts.ready; const blob = await new Promise(r => make().toBlob(r, 'image/png')); await hand(blob, filename, done);
}
async function hand(blob, filename, done) {
  if (saver) { try { await saver.save({ filename, data: blob }); toast(done); } catch { toast('Not saved.'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); toast(done);
}
$('save').onclick = () => keep(() => picture(pattern, YARNS[yarn], y, whose === 'mine'), 'ugly-commits.png', 'Saved. Wear it with pride.');
$('film').onclick = async () => {
  const b = $('film'); b.disabled = true; toast('Filming. Keep this page in front…'); await document.fonts.ready;
  try { const v = await movie(pattern, YARNS[yarn], y, whose === 'mine', k => { b.textContent = `Filming ${Math.round(k * 100)}%`; }); await hand(v, `ugly-commits.${v.type.includes('mp4') ? 'mp4' : 'webm'}`, 'Saved. Post it before Christmas.'); } catch { toast('This browser couldn’t film it. Save a picture instead.'); }
  b.textContent = 'Save a video'; b.disabled = false;
};
$('chart').onclick = () => keep(() => chart(pattern, YARNS[yarn], y), 'ugly-commits-knitting-chart.png', 'Saved. If you really knit it, please send a photo.');
$('link').onclick = async () => { try { await navigator.clipboard.writeText(location.origin + location.pathname + '#' + pack(y, yarn)); toast('Copied. The whole year is in the link.'); } catch { toast('Copying is blocked here.'); } };

// ---------------------------------------------------------------- begin
const opened = () => { const l = unpack(location.hash); if (!l) return false; let own = /[?&]mine\b/.test(location.search); try { own ||= localStorage.getItem(OWN) === location.hash; } catch {} dye(YARNS[l.yarn] ? l.yarn : 0); wear(l.year, own ? 'mine' : 'theirs'); if (own) keepOwn(); return true; };
// a new size starts a new sweater, but carries on from the same row
const refit = () => { clearTimeout(sizeT); sizeT = setTimeout(() => { if (!s || Math.abs(room() * scale - s.u) <= 0.05) return; const row = rows, busy = knitting; build(busy); if (busy) rows = row; }, 120); };
let sizeT = 0; addEventListener('resize', refit); if (window.ResizeObserver) new ResizeObserver(refit).observe($('rack')); addEventListener('hashchange', opened);
// WebKit can get here before the style sheet does, and then the sweater would be measured for an empty page
const css = document.querySelector('link[href*="style.css"]'), dressed = !css || css.sheet ? null : new Promise(r => { css.onload = css.onerror = r; setTimeout(r, 3000); });
(async () => { await dressed; const settled = document.readyState === 'complete' ? Promise.resolve() : new Promise(r => addEventListener('load', r, { once: true })); try { await Promise.race([settled.then(() => document.fonts.load('20px "Bagel Fat One"', 'Ugly')), new Promise(r => setTimeout(r, 1500))]); } catch {} dye(0); if (!opened()) wear(sample(), 'sample'); requestAnimationFrame(loop); })();
window.uglyCommits = { get year() { return y; }, get sweater() { return s; }, get knitting() { return knitting; }, wear, build, finish() { rows = 9999; } };
