import { tally, year, first, pack, unpack, sample, today } from './data.js';
import { knit, day, ROWS } from './chart.js';
import { YARNS } from './wool.js';
import { Sweater, SHAPE } from './sweater.js';
import { label } from './label.js';
import { picture, chart, movie, film } from './paper.js';
import { commits, people, fromEntry, fromFiles, fromHandle, together } from './git.js';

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
function dye(i) { yarn = i; const t = YARNS[i], d = document.documentElement.style; d.setProperty('--wall', t.wall); d.setProperty('--thread', t.c[0]); d.setProperty('--deep', t.c[5]); [...$('yarns').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i)); }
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
const ask = $('ask'), wrong = t => { $('wrong').textContent = t; }, some = (n, one, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
// inside claude.ai the page can't reach anything, so there it's your own folder and nothing else
const server = (() => { const at = document.querySelector('meta[name=server]')?.content; try { return at && !framed ? new URL(at, location.href) : null; } catch { return null; } })(), handy = matchMedia('(hover: none) and (pointer: coarse)').matches, picker = !framed && window.showDirectoryPicker;
// Safari leaves hidden folders out of what it hands over, and .git is one
const blind = /^((?!Chrom|Android).)*Safari/.test(navigator.userAgent);
const TITLE = { ways: framed ? 'Where are your projects?' : 'Whose commits?', busy: 'Counting your commits', people: 'Which one is you?' };
const step = now => { for (const k in TITLE) $(k).hidden = k !== now; $('ask-title').textContent = TITLE[now]; $('never').textContent = now === 'busy' ? 'Stop' : 'Never mind'; };
const open = () => { if (!ask.open) ask.showModal(); };
$('way-name').hidden = framed; $('way-folder').hidden = (handy || blind) && !framed; $('pick').hidden = $('folder-note').hidden = blind; $('uploading').hidden = !!picker; $('pocket-title').hidden = framed; $('ask').classList.toggle('only', framed);
if (framed) $('pocket-how').textContent = handy ? 'They’re probably on your computer. Open this page there.' : blind ? 'Safari can’t see git repositories. Open this page in Chrome, Edge or Firefox.' : 'Drop the folder here, or';
if (server) { $('who-note').textContent = 'Counts what’s public on your profile. The name goes to our server, which looks it up on GitHub.'; fetch(new URL('api/github/me', server)).then(r => r.json()).then(j => { $('way-sign').hidden = !j.signIn; }).catch(() => {}); }
$('mine').onclick = () => { wrong(''); step('ways'); open(); (!framed ? $('way-sign').hidden ? $('who') : $('sign') : blind ? $('never') : $('pick')).focus(); };
const OWN = 'ugly-commits-mine', keepOwn = () => { if (framed || whose !== 'mine') return; const h = '#' + pack(y, yarn); try { history.replaceState(null, '', location.pathname + h); localStorage.setItem(OWN, h); } catch {} };
let asking = null; ask.addEventListener('close', () => { asking?.abort(); asking = null; step('ways'); }); $('never').onclick = () => ask.close();
const put = next => { asking = null; ask.close(); step('ways'); wear(next, 'mine'); keepOwn(); if (innerWidth <= 820) $('rack').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); };

$('sign').onclick = () => { $('sign').disabled = true; location.href = new URL('api/github/login?day=' + today(), server); }; addEventListener('pageshow', () => { $('sign').disabled = false; });
const SORRY = { no: 'You said no, so nothing was read. The other ways still work.', late: 'That took too long. Sign in again?', down: 'GitHub isn’t answering. Try again in a minute.', off: 'Signing in isn’t set up here.', none: 'GitHub has nothing by you in the last year.' };

async function fetchHub() {
  const who = $('who').value.trim().replace(/^@|^https?:\/\/github\.com\//g, '').replace(/\/.*$/, ''); if (!/^[A-Za-z0-9-]{1,39}$/.test(who)) return wrong('That doesn’t look like a GitHub name.');
  $('fetch').disabled = true; wrong(''); asking?.abort(); const me = asking = new AbortController(), end = today();
  try {
    const r = await fetch(server ? new URL('api/github/user/' + who, server) : `https://github-contributions-api.jogruber.de/v4/${who}?y=last`, { signal: me.signal }), j = await r.json().catch(() => ({})); if (me.signal.aborted) return;
    if (!r.ok) return wrong(server && j.error || (r.status === 404 ? `GitHub doesn’t know anybody called ${who}.` : 'Couldn’t reach GitHub. Try again in a minute.'));
    const next = year(tally(server ? Object.entries(j.days) : j.contributions.map(d => [d.date, d.count])), end, who); if (!next.total) return wrong(`${who} has nothing public this year.${$('way-folder').hidden ? '' : ' Private work is in your projects folder.'}`); put(next);
  } catch { if (!me.signal.aborted) wrong('Couldn’t reach GitHub. Try again in a minute.'); } finally { $('fetch').disabled = false; }
}
$('fetch').onclick = fetchHub; $('who').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fetchHub(); } });

/** Reads the repositories in a folder, right here, and knits what's yours. */
async function rummage(root) {
  asking?.abort(); const me = asking = new AbortController(), to = today(), from = first(to); wrong(''); $('count').textContent = 'Looking for repositories…'; step('busy');
  // a small folder is done before there's anything to look at
  const slow = setTimeout(() => { if (asking === me) { open(); $('never').focus(); } }, ask.open ? 0 : 200);
  let r, fault, last = 0; try { r = await commits(root, { from, to, stop: me.signal, tell: (k, n) => { if (performance.now() - last < 80) return; last = performance.now(); $('count').textContent = k ? some(k, 'repository', 'repositories') + (n ? ', ' + some(n, 'commit') : '') : 'Looking for repositories…'; } }); } catch { fault = 'Your browser couldn’t read that folder.'; }
  clearTimeout(slow); if (asking !== me) return; asking = null;
  const back = t => { step('ways'); open(); wrong(t); $('pick').focus(); }, name = root.name ? `“${root.name}”` : 'there'; if (fault) return back(fault);
  if (!r.repositories) return back(r.elsewhere.length ? `“${r.elsewhere[0]}” is part of a repository somewhere else. Choose the folder they’re both in.` : r.broken.length ? `The repositories in ${name} couldn’t be read.` : blind ? 'Safari can’t see git repositories. Open this page in Chrome, Edge or Firefox.' : `There are no git repositories in ${name}. Choose the folder your projects are in.`);
  const knit = (list, by) => {
    put(year(tally(list.map(c => [c.day, 1])), to));
    const odd = [r.shallow.length && `${r.shallow.length === 1 ? `“${r.shallow[0]}” is` : `${r.shallow.length} of them are`} missing older commits, because only part was downloaded.`, r.broken.length && `${r.broken.length === 1 ? `“${r.broken[0]}”` : r.broken.length + ' of them'} couldn’t be read completely.`, r.elsewhere.length && `${r.elsewhere.length === 1 ? `“${r.elsewhere[0]}” isn’t` : `${r.elsewhere.length} folders aren’t`} counted, because the repository is somewhere else.`].filter(Boolean);
    toast(`${some(list.length, 'commit')} in ${some(r.repositories, 'repository', 'repositories')}, by ${by.length > 2 ? `${by[0]} and ${by.length - 1} more addresses` : by.join(' and ')}. ${odd.join(' ')}`.trim(), odd.length ? 20000 : 9000);
  };
  const mine = r.commits.filter(c => r.who.includes(c.mail.toLowerCase())); if (mine.length) return knit(mine, [...new Set(mine.map(c => c.mail.toLowerCase()))]);
  if (!r.commits.length) return back(`Nothing in ${name} was committed in the last year.`);
  $('people-why').textContent = r.who.length ? `None of these commits are by ${r.who[0]}.` : 'These repositories don’t say whose computer this is.';
  $('names').replaceChildren(...people(r.commits).slice(0, 6).map(p => { const b = document.createElement('button'), n = document.createElement('small'); b.type = 'button'; b.append(p.name.slice(0, 60), n); n.textContent = some(p.n, 'commit'); b.onclick = () => knit(r.commits.filter(c => p.mails.has(c.mail.toLowerCase())), [...p.mails]); return b; }));
  step('people'); open(); $('names').firstChild.focus();
}
const old = () => { $('folder').click(); };
$('pick').onclick = async () => { wrong(''); if (!picker) return old(); let h; try { h = await showDirectoryPicker({ id: 'projects', mode: 'read' }); } catch (e) { if (e.name !== 'AbortError') old(); return; } rummage(fromHandle(h)); };
$('folder').onchange = () => { const l = [...$('folder').files]; $('folder').value = ''; if (l.length) rummage(fromFiles(l)); };

// a folder can be dropped anywhere on the page
let over = 0; const drop = $('drop'), veil = on => { clearTimeout(over); if (on) over = setTimeout(veil, 700); if (drop.matches('.on') === !!on) return; drop.classList.toggle('on', !!on); try { on ? drop.showPopover() : drop.hidePopover(); } catch {} }, holds = e => e.dataTransfer?.types.includes('Files');
for (const k of ['dragenter', 'dragover']) addEventListener(k, e => { if (holds(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; veil(true); } }); addEventListener('dragleave', e => { if (!e.relatedTarget) veil(false); });
addEventListener('drop', e => {
  if (!holds(e)) return; e.preventDefault(); veil(false); const l = [...e.dataTransfer.items].filter(i => i.kind === 'file').map(i => i.webkitGetAsEntry?.()).filter(Boolean), dirs = l.filter(x => x.isDirectory);
  if (dirs.length) return rummage(together(dirs.map(x => fromEntry(x)))); asking?.abort(); asking = null; step('ways'); open(); wrong('That’s a file. Drop the folder your projects are in.');
});

// ---------------------------------------------------------------- keeping it
let toastT = 0; const toast = (t, ms = 4000) => { $('toast').textContent = t; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').textContent = ''; }, ms); };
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
// back from GitHub without a sweater, or sent here by the terminal version to choose a folder
const arrive = q => {
  const why = SORRY[q.get('sorry')]; if (q.has('kept')) toast('GitHub didn’t confirm that it took the permission back. You can remove it in your GitHub settings, under Applications.', 20000);
  if (!why && !q.has('folder')) return; history.replaceState(null, '', location.pathname + location.hash); $('mine').click(); if (why) wrong(why); else $('pick').focus();
};
// a new size starts a new sweater, but carries on from the same row
const refit = () => { clearTimeout(sizeT); sizeT = setTimeout(() => { if (!s || Math.abs(room() * scale - s.u) <= 0.05) return; const row = rows, busy = knitting; build(busy); if (busy) rows = row; }, 120); };
let sizeT = 0; addEventListener('resize', refit); if (window.ResizeObserver) new ResizeObserver(refit).observe($('rack')); addEventListener('hashchange', opened);
// WebKit can get here before the style sheet does, and then the sweater would be measured for an empty page
const css = document.querySelector('link[href*="style.css"]'), dressed = !css || css.sheet ? null : new Promise(r => { css.onload = css.onerror = r; setTimeout(r, 3000); });
(async () => { await dressed; const settled = document.readyState === 'complete' ? Promise.resolve() : new Promise(r => addEventListener('load', r, { once: true })); try { await Promise.race([settled.then(() => document.fonts.load('20px "Bagel Fat One"', 'Ugly')), new Promise(r => setTimeout(r, 1500))]); } catch {} dye(0); const q = new URLSearchParams(location.search); if (q.has('sorry') && !location.hash) try { history.replaceState(null, '', location.search + (localStorage.getItem(OWN) || '')); } catch {} if (!opened()) wear(sample(), 'sample'); requestAnimationFrame(loop); arrive(q); })();
window.uglyCommits = { get year() { return y; }, get sweater() { return s; }, get knitting() { return knitting; }, wear, build, finish() { rows = 9999; } };
