// A year of commits: where it comes from, and what there is to say about it.
export const DAY = 86400000;
export const WEEKS = 53;
const iso = t => new Date(t).toISOString().slice(0, 10), time = d => Date.parse(d + 'T00:00:00Z');
export const today = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Counts per day, from whatever people paste: `git log` dates, `uniq -c` output, or JSON. */
export function read(text) {
  const n = new Map(), add = (d, k) => { if (!Number.isNaN(time(d)) && k > 0) n.set(d, Math.min(9999, (n.get(d) || 0) + k)); };
  if (/^\s*[[{]/.test(text)) { const j = JSON.parse(text), list = Array.isArray(j) ? j : j.contributions || []; for (const x of list.flat()) if (typeof x?.date === 'string') add(x.date.slice(0, 10), +(x.count ?? x.contributionCount ?? 1)); return n; }
  // one date a line, maybe with a count in front of it. Dates inside commit messages don't count twice
  for (const line of text.split('\n')) { const m = line.match(/^\s*(?:(\d{1,4})\s+)?(?:Date:\s+)?["']?(\d{4}-\d{2}-\d{2})(?!\d)/); if (m) add(m[2], m[1] ? +m[1] : 1); }
  return n;
}

/** The 53 weeks that end today, Sunday first, like the squares everybody knows. */
export function year(counts, end = today(), who = '') {
  const last = time(end), first = last - new Date(last).getUTCDay() * DAY - (WEEKS - 1) * 7 * DAY, days = [];
  for (let t = first; t <= last; t += DAY) days.push({ date: iso(t), n: counts.get(iso(t)) || 0 });
  // four levels of busy, split where your own days split
  const busy = days.map(d => d.n).filter(Boolean).sort((a, b) => a - b), cut = q => busy[Math.min(busy.length - 1, Math.floor(busy.length * q))] ?? 1, c = [cut(0.25), cut(0.5), cut(0.8)];
  for (const d of days) d.level = !d.n ? 0 : d.n > c[2] ? 4 : d.n > c[1] ? 3 : d.n > c[0] ? 2 : 1;
  if (busy.length && !days.some(d => d.level === 4)) for (const d of days) if (d.n === busy[busy.length - 1]) d.level = 4;
  // the calendar year most of it is in: early in January, that's still last year
  return { days, who, end, name: iso(last - 182 * DAY).slice(0, 4), ...sums(days) };
}

function sums(days) {
  const total = days.reduce((s, d) => s + d.n, 0), months = new Array(12).fill(0), weekdays = new Array(7).fill(0); let run = 0, streak = { n: 0, from: '', to: '' }, best = days[0], seen = 0;
  // the first week belongs to the same month as the last one, a year ago. Count it, but only once
  days.forEach((d, i) => { months[+d.date.slice(5, 7) - 1] += d.n; weekdays[i % 7] += d.n; if (d.n) seen++; if (d.n > best.n) best = d; run = d.n ? run + 1 : 0; if (run > streak.n) streak = { n: run, from: days[i - run + 1].date, to: d.date }; });
  const top = l => l.indexOf(Math.max(...l)), low = l => l.indexOf(Math.min(...l));
  return { total, months, weekdays, streak, best, active: seen, topMonth: top(months), lowMonth: low(months), topWeekday: top(weekdays), weekend: total ? (weekdays[0] + weekdays[6]) / total : 0 };
}

const A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** A year in a link. One character a day, quiet stretches squeezed, big days with a dot in front. */
export function pack(y, yarn = 0) {
  let s = '', gap = 0; const flush = () => { while (gap) { const k = Math.min(61, gap); s += k > 2 ? '_' + A[k] : '0'.repeat(k); gap -= k; } };
  for (const { n } of y.days) { if (!n) { gap++; continue; } flush(); s += n < 62 ? A[n] : '.' + A[Math.floor(Math.min(3843, n) / 62)] + A[Math.min(3843, n) % 62]; }
  return `u1${A[yarn]}${Math.round(time(y.end) / DAY).toString(36)}-${s}-${y.who.replace(/[^A-Za-z0-9-]/g, '').slice(0, 39)}`;
}
export function unpack(text) {
  const m = text.replace(/^#/, '').match(/^u1([0-9])([0-9a-z]{3,5})-([0-9a-zA-Z_.]*)-([A-Za-z0-9-]{0,39})$/); if (!m) return null;
  const end = parseInt(m[2], 36) * DAY; if (!(end > 0 && end < 7e12)) return null; const ns = []; const v = c => A.indexOf(c);
  for (let i = 0; i < m[3].length; i++) { const c = m[3][i]; if (c === '_') { const k = v(m[3][++i] || '0'); for (let j = 0; j < k; j++) ns.push(0); } else if (c === '.') { ns.push(v(m[3][i + 1] || '0') * 62 + v(m[3][i + 2] || '0')); i += 2; } else ns.push(v(c)); }
  if (ns.length > 371 || ns.some(n => n < 0)) return null;
  const counts = new Map(), first = end - new Date(end).getUTCDay() * DAY - (WEEKS - 1) * 7 * DAY; ns.forEach((n, i) => { if (n) counts.set(iso(first + i * DAY), n); });
  return { year: year(counts, iso(end), m[4]), yarn: +m[1] };
}

/** Somebody's year, made up: they ship on Tuesdays, vanish in August, and had one very bad November. */
export function sample(end = today()) {
  let s = 20261222; const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const last = time(end), counts = new Map(), mood = [0.7, 0.8, 1, 1.1, 0.95, 0.75, 0.6, 0.12, 1.05, 1.2, 1.9, 0.9], week = [0.22, 0.95, 1.5, 1.2, 1.05, 0.7, 0.16];
  for (let t = last - 371 * DAY; t <= last; t += DAY) { const d = new Date(t), k = mood[d.getUTCMonth()] * week[d.getUTCDay()], n = rnd() < Math.min(0.96, k * 0.85) ? Math.ceil(-Math.log(1 - rnd()) * 4.2 * k) : 0; if (n) counts.set(iso(t), n); }
  return year(counts, end, '');
}
