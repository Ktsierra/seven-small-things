// Where the sheet comes from. Online talks to the server. Solo is the same thing for a copy of this
// page without one: it keeps your lines in this browser and follows the same rules.
import { In, INK, LEAST, LEVELS, Out, Pen, SAY, SHORTEST, UNDO, boxOf, filled, fromAfar, idOf, keyOf, keyOfId, lengthOf, nearest, NEAR, opening, pack, placeOf, square, tidy, unpack } from './rules.js';

export const SINCE = 1767225600;                                   // the sheet counts its seconds from the first day of 2026
export const now = () => Math.floor(Date.now() / 1000) - SINCE;

export class Online {
  constructor(server, hear) { this.url = new URL('api/sheet', new URL(server, location.href)); this.hear = hear; this.wait = 400; this.asked = 0; this.open(); }
  open() {
    const url = new URL(this.url); url.protocol = url.protocol.replace('http', 'ws'); const ws = this.ws = new WebSocket(url); ws.binaryType = 'arraybuffer';
    ws.onmessage = e => { this.wait = 400; this.heard = Date.now(); if (typeof e.data !== 'string') return this.unpack(new Uint8Array(e.data)); if (e.data !== 'o') this.hear(JSON.parse(e.data)); };
    ws.onclose = () => { if (this.ws !== ws) return; clearInterval(this.beat); this.hear({ t: 'lost' }); setTimeout(() => this.open(), this.wait * (0.7 + Math.random() * 0.6)); this.wait = Math.min(20000, this.wait * 1.8); };
    // the server answers this without waking up, and a line that went dead silently is noticed
    this.heard = Date.now(); this.beat = setInterval(() => { if (Date.now() - this.heard > 75000) return ws.close(); if (ws.readyState === 1) ws.send('.'); }, 30000);
  }
  say(m) { if (this.ws.readyState !== 1) return false; this.ws.send(JSON.stringify(m)); return true; }
  unpack(bytes) {
    const r = new In(bytes), what = r.u();
    if (what === SAY.LINES) { const level = r.u(), lines = []; while (r.left) lines.push(unpack(r)); this.hear({ t: 'lines', level, lines }); }
    else if (what === SAY.LIVE) { const list = []; for (let n = r.u(); n > 0; n--) this.hear({ t: 'done', line: unpack(r) }); while (r.left) { const id = r.u(), from = r.u(), l = { id, from }; if (!from) Object.assign(l, { x: r.s(), y: r.s() }); l.p = r.steps(r.u()); list.push(l); } this.hear({ t: 'live', list }); }
    else if (what === SAY.DONE) { const ref = r.u(), ink = r.u(); this.hear({ t: 'done', ref, ink, line: unpack(r) }); }
    else if (what === SAY.PENS) { const pens = []; while (r.left) pens.push({ id: r.u(), x: r.s() * 64, y: r.s() * 64 }); this.hear({ t: 'pens', pens }); }
    else if (what === SAY.HOME) { const lines = []; while (r.left) lines.push(unpack(r)); this.hear({ t: 'home', lines }); }
  }
  look(box, level, squares) { return this.say({ t: 'look', v: box.map(Math.round), l: level, s: squares.flat() }); }
  start(r, f, x, y) { return this.say({ t: 'start', r, f, x, y }); }
  steps(r, p) { if (this.ws.readyState === 1) this.ws.send(new Out().u(SAY.STEPS).u(r).all(p).done()); }
  /** The empty message afterwards is what makes the server tell the others, if nobody else is drawing. */
  end(r) { this.say({ t: 'end', r }); setTimeout(() => this.steps(r, []), 250); }
  drop(r) { this.say({ t: 'drop', r }); }
}

const KEY = 'long-line-sheet-', BOOK = 100;                       // a hundred lines to a page, so saving stays quick
const to64 = b => { let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s); }, from64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
export class Solo {
  constructor(hear) { this.hear = hear; this.solo = true; this.lines = new Map(); this.next = new Map(); this.own = []; this.length = 0; this.ink = { ink: INK, at: 0 }; this.box = [0, 0, 0, 0]; this.kept = true; this.open(); }
  async open() {
    for (const l of opening(await (await fetch(new URL('doodles.json', import.meta.url))).json())) this.put(l);
    try { for (let k = 0, t; (t = localStorage.getItem(KEY + k)); k++) { const r = new In(from64(t)); while (r.left) { const l = unpack(r); if (l.gone && this.lines.has(l.id)) this.take(l.id); else if (!l.gone) this.put(l); this.own.push(l); } } localStorage.setItem(KEY + 'try', '1'); localStorage.removeItem(KEY + 'try'); } catch { this.kept = false; }
    this.hear({ t: 'hi', ...this.sums(), ink: INK });
  }
  sums() { return { lines: this.lines.size, length: this.length, box: this.box, people: 1 }; }
  put(l) { const key = keyOfId(l.id); this.lines.set(l.id, l); this.next.set(key, Math.max(this.next.get(key) || 0, placeOf(l.id))); this.length += lengthOf(l.p); this.seq = Math.max(this.seq || 0, l.seq); const b = boxOf(l); this.box = [Math.min(this.box[0], b[0]), Math.min(this.box[1], b[1]), Math.max(this.box[2], b[2]), Math.max(this.box[3], b[3])]; }
  take(id) { const l = this.lines.get(id); if (!l) return; this.lines.delete(id); this.length -= lengthOf(l.p); }
  keep(l) { this.own.push(l); const k = Math.floor((this.own.length - 1) / BOOK), out = new Out(); for (const o of this.own.slice(k * BOOK)) pack(o, out); try { localStorage.setItem(KEY + k, to64(out.done())); } catch { this.kept = false; } }
  say() { return true; }

  look(box, level, squares) {
    const { size } = LEVELS[level], want = new Map(squares.filter(s => s[2] < 0).map(([i, j]) => [i + ',' + j, []])); this.far ||= [new Map(), new Map(), new Map()];
    if (want.size) for (const l of this.lines.values()) { const list = want.get(Math.floor(l.x / size) + ',' + Math.floor(l.y / size)); if (!list) continue; let f = this.far[level].get(l.id); if (f === undefined) this.far[level].set(l.id, f = level ? fromAfar(l, level) : l); if (f) list.push({ ...f }); }
    const lines = [...want.values()].flat(); if (lines.length) this.hear({ t: 'lines', level, lines }); this.hear({ t: 'seen', l: level, seq: this.seq, s: squares.flatMap(([i, j]) => [i, j]) }); return true;
  }
  start(r, from, x, y) {
    const parent = this.lines.get(from), ink = filled(this.ink.ink, this.ink.at, Date.now());
    if (from ? !parent || nearest(parent, x, y).d > NEAR : Math.hypot(x, y) > NEAR) return this.hear({ t: 'no', r }) || true;
    this.pen = { r, from, x, y, deep: parent ? parent.deep + 1 : 1, pen: new Pen(x, y, ink) }; return true;
  }
  steps(r, p) { const w = this.pen; if (w?.r === r) for (let i = 0; i < p.length; i += 2) w.pen.step(p[i], p[i + 1]); }
  drop() { this.pen = null; }
  end(r) {
    const w = this.pen; this.pen = null; if (w?.r !== r || w.pen.length < SHORTEST) return this.hear({ t: 'no', r });
    this.ink = { ink: Math.max(0, Math.min(w.pen.ink, w.pen.ink + w.pen.length - LEAST)), at: Date.now() };
    const key = keyOf(square(w.x), square(w.y)), line = { id: idOf(key, (this.next.get(key) || 0) + 1), seq: this.seq + 1, at: now(), from: w.from, deep: w.deep, x: w.x, y: w.y, p: tidy(w.pen.p) };
    this.put(line); this.keep(line); this.hear({ t: 'done', ref: r, ink: Math.round(this.ink.ink), line: { ...line } }); this.hear({ t: 'now', ...this.sums() });
  }
  erase(id) { const l = this.lines.get(id); if (!l) return; this.take(id); this.keep({ ...l, gone: true, p: [] }); this.hear({ t: 'gone', ids: [id] }); this.hear({ t: 'now', ...this.sums() }); }
  undo(id) { const l = this.lines.get(id); if (l && now() - l.at <= UNDO + 5 && ![...this.lines.values()].some(o => o.from === id)) this.erase(id); }
  /** Your own lines can go. The opening drawing stays, it is what everything hangs on. */
  mine(id) { return !!this.lines.get(id)?.at; }
  home(id) { const lines = []; for (let l = this.lines.get(id); l && lines.length < 4000; l = this.lines.get(l.from) || this.own.find(o => o.gone && o.id === l.from)) lines.push({ ...l }); this.hear({ t: 'home', lines }); }
}
