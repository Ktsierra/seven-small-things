// The one endless sheet of The Long Line. Everybody's pens and screens are connected to this one object.
//
// It sleeps whenever nobody draws (hibernation), with everybody still connected. So there are no timers in
// here, and whatever it has to remember about a person travels with their connection (`save`). Finished
// lines are in SQLite: one row for every 64 lines of a square, written again when a line is added to it.
import { DurableObject } from 'cloudflare:workers';
import {
  HASTE, In, INK, LEAST, LEVELS, LIMIT, NEAR, Out, POINTS, Pen, REFILL, SAY, SHORTEST, TILE, UNDO, boxOf, cornerOf, filled, fromAfar,
  idOf, keyOf, keyOfId, lengthOf, nearest, opening, pack, placeOf, square, tidy, touches, unpack,
} from '../public/long-line/web/rules.js';
import doodles from '../public/long-line/web/doodles.json';

const SINCE = 1767225600, PAGE = 64, PAGES = 4096, DAY = 86400;            // seconds are counted from the first day of 2026
const FLUSH = 75, SENDS = 5000, FAR = 1000, IDLE = 60000, GRACE = 260;                    // ms between updates; messages a second, all together; ms between the arrows' updates, until a silent pen is lifted; ink forgiven for a slow connection
const FORGET = 14, SHARED = 8;                                              // days an address is remembered (as a hash); full tanks one address has together
const WIDEST = [260000, 1100000, 5200000];                                   // the widest view of every level, so nobody can listen to the whole sheet in detail
const now = () => Math.floor(Date.now() / 1000) - SINCE, today = () => Math.floor(Date.now() / 1000 / DAY);
const whole = (...n) => n.every(Number.isSafeInteger);
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization', 'cache-control': 'no-store' };
const join = list => { let n = 0; for (const b of list) n += b.length; const out = new Uint8Array(n); n = 0; for (const b of list) { out.set(b, n); n += b.length; } return out; };

export class Sheet extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    const limit = (name, usual) => Number(env[name]) || usual;
    this.max = { windows: limit('SHEET_WINDOWS', 40), all: limit('SHEET_PEOPLE', 2000), lines: limit('SHEET_LINES_A_DAY', 40000), each: limit('SHEET_LINES_EACH', 2000), tanks: limit('SHEET_TANKS', SHARED) };
    this.people = new Map(); this.lives = new Map(); this.addresses = new Map();   // connections, lines being drawn, what one address does together
    this.squares = new Map(); this.afar = new Map(); this.held = 0;                // read from the database when somebody looks, forgotten when there is too much of it
    this.done = []; this.flushed = 0; this.pointed = 0; this.counted = 0; this.owed = false;
    try { this.book = this.sql.exec('SELECT * FROM book').toArray()[0]; } catch { this.begin(); }
    for (const ws of ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a) this.restore(ws, a); }
    // the parent of a finished line was still being drawn when everything stopped: keep what there was of it
    for (const { data } of this.sql.exec('SELECT data FROM draft').toArray()) { const r = new In(new Uint8Array(data)), p = r.u(), l = unpack(r); if (!this.lives.has(l.id)) { if (!this.find(l.id)) this.write({ ...l, seq: this.book.seq + 1 }, p); this.sql.exec('DELETE FROM draft WHERE id = ?', l.id); } }
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('.', 'o'));       // “are you there?” is answered without waking up
  }

  /** The very first time: the tables, and the drawing everything grows from. */
  begin() {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`CREATE TABLE IF NOT EXISTS part (key INTEGER PRIMARY KEY, data BLOB NOT NULL, who BLOB NOT NULL);
        CREATE TABLE IF NOT EXISTS draft (id INTEGER PRIMARY KEY, data BLOB NOT NULL);
        CREATE TABLE IF NOT EXISTS person (hash TEXT PRIMARY KEY, p INTEGER, day INTEGER, until INTEGER) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS report (id INTEGER PRIMARY KEY, n INTEGER, seq INTEGER, x INTEGER, y INTEGER);
        CREATE TABLE book (id INTEGER PRIMARY KEY, lines INTEGER, seq INTEGER, length REAL, x0 INTEGER, y0 INTEGER, x1 INTEGER, y1 INTEGER, day INTEGER, drawn INTEGER, salt BLOB);`);
      this.sql.exec('INSERT INTO book VALUES (0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ?)', crypto.getRandomValues(new Uint8Array(24)));
      this.book = this.sql.exec('SELECT * FROM book').one(); const parts = new Set();
      for (const l of opening(doodles)) { parts.add(this.put(l, 0)); this.count(l, 1); } this.book.seq = this.book.lines; for (const k of parts) this.savePart(k); this.saveBook();
    });
  }

  // ---------------------------------------------------------------- lines, in squares, in rows of 64
  square(key) {
    let sq = this.squares.get(key); if (sq) { this.squares.delete(key); this.squares.set(key, sq); return sq; }
    const [tx, ty] = cornerOf(key); this.load(tx, ty, ty); return this.squares.get(key);
  }
  /** Reads a column of squares, also the empty ones, so nobody has to ask for them again. */
  load(tx, ty0, ty1) {
    const a = keyOf(tx, ty0), b = keyOf(tx, ty1); let missing = false; for (let k = a; k <= b; k++) if (!this.squares.has(k)) missing = true; if (!missing) return;
    const rows = this.sql.exec('SELECT key, data, who FROM part WHERE key >= ? AND key < ?', a * PAGES, (b + 1) * PAGES).toArray(), fresh = new Set();
    for (let k = a; k <= b; k++) if (!this.squares.has(k)) { this.squares.set(k, { list: [], next: 0 }); fresh.add(k); }
    for (const { key, data, who } of rows) {
      const k = Math.floor(key / PAGES); if (!fresh.has(k)) continue; const sq = this.squares.get(k), bytes = new Uint8Array(data), r = new In(bytes), w = new In(new Uint8Array(who));
      while (r.left) { const n = r.u(), at = r.i, b = bytes.subarray(at, at + n), h = new In(b), id = h.u(), seq = h.u(); r.i = at + n; h.u(); h.s(); sq.list.push({ id, seq, bytes: b, p: w.u(), gone: h.u() % 2 === 1 }); sq.next = Math.max(sq.next, placeOf(id)); this.held++; }
    }
    for (const id of this.lives.keys()) if (fresh.has(keyOfId(id))) { const sq = this.squares.get(keyOfId(id)); sq.next = Math.max(sq.next, placeOf(id)); }
    if (this.held > 90000) for (const [k, sq] of this.squares) { if (this.held < 60000) break; if (k >= a && k <= b) continue; this.held -= sq.list.length; this.squares.delete(k); }
  }
  find(id) { return this.square(keyOfId(id)).list.find(e => e.id === id); }
  line(id) { const e = whole(id) && id > 0 && id < 2 ** 44 ? this.find(id) : null; return e ? unpack(new In(e.bytes)) : null; }

  put(line, p) { const key = keyOfId(line.id), sq = this.squares.get(key) || (this.squares.set(key, { list: [], next: 0 }), this.squares.get(key)); sq.next = Math.max(sq.next, placeOf(line.id)); sq.list.push({ id: line.id, seq: line.seq, bytes: pack(line).done(), p, gone: false }); this.held++; return key * PAGES + Math.floor((sq.list.length - 1) / PAGE); }
  savePart(part) {
    const from = part % PAGES * PAGE, data = [], who = new Out(); for (const e of this.squares.get(Math.floor(part / PAGES)).list.slice(from, from + PAGE)) { data.push(new Out().u(e.bytes.length).done(), e.bytes); who.u(e.p); }
    this.sql.exec('INSERT INTO part VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET data = excluded.data, who = excluded.who', part, join(data), who.done());
  }
  count(line, n) { const b = this.book, l = boxOf(line); b.lines += n; b.length += n * lengthOf(line.p); if (n > 0) { b.x0 = Math.min(b.x0, l[0]); b.y0 = Math.min(b.y0, l[1]); b.x1 = Math.max(b.x1, l[2]); b.y1 = Math.max(b.y1, l[3]); } }
  saveBook() { const b = this.book; this.sql.exec('UPDATE book SET lines = ?, seq = ?, length = ?, x0 = ?, y0 = ?, x1 = ?, y1 = ?, day = ?, drawn = ? WHERE id = 0', b.lines, b.seq, b.length, b.x0, b.y0, b.x1, b.y1, b.day, b.drawn); }
  /** Two rows for a line: the part of the square it is in, and the book. */
  write(line, p) {
    const key = keyOfId(line.id), sq = this.square(key), was = { ...this.book };
    try { this.ctx.storage.transactionSync(() => { const part = this.put(line, p), b = this.book; b.seq = line.seq; this.count(line, 1); if (b.day !== today()) { b.day = today(); b.drawn = 0; } b.drawn++; this.savePart(part); this.saveBook(); }); } catch (e) { sq.list.pop(); this.book = was; throw e; }
    LEVELS.forEach((l, level) => { const list = level && this.afar.get(level + ':' + square(line.x * TILE / l.size) + ',' + square(line.y * TILE / l.size)), f = list && fromAfar(line, level); if (f) list.push({ seq: line.seq, bytes: pack(f).done() }); });
  }
  /** Erased lines leave a mark, so that the lines that start on them still know their way home. */
  erase(ids) {
    const parts = new Set(), gone = [];
    for (const id of ids) {
      const key = keyOfId(id), { list } = this.square(key), i = list.findIndex(e => e.id === id), e = list[i]; if (!e || e.gone) continue;
      const line = unpack(new In(e.bytes)); this.count(line, -1); list[i] = { ...e, gone: true, bytes: pack({ ...line, p: [], gone: true }).done() }; parts.add(key * PAGES + Math.floor(i / PAGE)); gone.push(id);
    }
    if (!gone.length) return 0; this.ctx.storage.transactionSync(() => { for (const p of parts) this.savePart(p); for (const id of gone) this.sql.exec('DELETE FROM report WHERE id = ?', id); this.saveBook(); });
    this.afar.clear(); for (let i = 0; i < gone.length; i += 500) this.toAll({ t: 'gone', ids: gone.slice(i, i + 500) }); this.sums(true); return gone.length;
  }
  /** A big square with only what can be seen from far away. Worked out once, then kept up to date. */
  coarse(level, i, j) {
    const name = `${level}:${i},${j}`; let list = this.afar.get(name); if (list) return list; list = []; const k = LEVELS[level].size / TILE;
    for (let tx = i * k; tx < (i + 1) * k; tx++) { if (Math.abs(tx) > 2047) continue; const y0 = Math.max(-2047, j * k), y1 = Math.min(2047, (j + 1) * k - 1); if (y0 > y1) continue; this.load(tx, y0, y1); for (let ty = y0; ty <= y1; ty++) for (const e of this.squares.get(keyOf(tx, ty))?.list || []) { const f = !e.gone && fromAfar(unpack(new In(e.bytes)), level); if (f) list.push({ seq: e.seq, bytes: pack(f).done() }); } }
    list.sort((a, b) => a.seq - b.seq); if (this.afar.size > 400) this.afar.clear(); this.afar.set(name, list); return list;
  }

  // ---------------------------------------------------------------- the door
  async fetch(request) {
    const url = new URL(request.url), what = url.pathname.replace(/^\/api\/sheet\/?/, '');
    if (request.method === 'OPTIONS') return new Response(null, { headers });
    if (what === 'export') return (await this.isOwner((request.headers.get('authorization') || '').replace(/^Bearer /, ''))) ? this.export() : new Response('This needs the owner’s key.', { status: 401, headers });
    if (what) return new Response('Nothing here.', { status: 404, headers });
    if (request.headers.get('upgrade') !== 'websocket') return Response.json({ people: this.people.size, lines: this.book.lines, metres: Math.round(this.book.length / 4000), drawing: this.lives.size }, { headers: { ...headers, 'cache-control': 'public, max-age=10' } });
    const h = await this.hash(request.headers.get('cf-connecting-ip') || ''), a = this.address(h);
    if (a.windows >= this.max.windows || this.people.size >= this.max.all) return new Response('Too many windows are open.', { status: 429, headers });
    const { 0: client, 1: server } = new WebSocketPair(); this.ctx.acceptWebSocket(server);
    const s = this.restore(server, { h, p: 0, owner: false, v: null, l: 0, ink: INK, at: Date.now(), w: null, last: null }); this.save(server, s);
    server.send(JSON.stringify({ t: 'hi', ...this.now(), ink: INK })); this.sums(this.people.size < 40, server); return new Response(null, { status: 101, webSocket: client });
  }
  /** Who somebody is, as far as this sheet wants to know: a salted hash that can't be turned back into an address. */
  async hash(ip) { const who = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip, text = new TextEncoder().encode(who), all = join([new Uint8Array(this.book.salt), text]); return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', all)).subarray(0, 12))); }
  address(h) { let a = this.addresses.get(h); if (!a) this.addresses.set(h, a = { windows: 0, ink: INK * this.max.tanks, at: Date.now(), tries: 0, lines: 0, day: 0 }); return a; }
  restore(ws, { w, ...rest }) {
    const s = { ...rest, w: null, know: new Set(), rate: 60, rateAt: Date.now(), bytes: 3e6, told: 0 }; this.people.set(ws, s); this.address(s.h).windows++;
    if (w) { const r = new In(w.p), pen = new Pen(w.x, w.y, w.ink + w.length); while (r.left) pen.step(r.s(), r.s()); s.w = { ...w, pen, sent: 0, heard: Date.now() }; this.lives.set(w.id, s.w); }
    return s;
  }
  save(ws, s) { const { h, p, owner, v, l, ink, at, last, w } = s; ws.serializeAttachment({ h, p, owner, v, l, ink, at, last, w: w && { r: w.r, id: w.id, from: w.from, deep: w.deep, x: w.x, y: w.y, t0: w.t0, kids: w.kids, drafted: w.drafted, ink: w.pen.ink, length: w.pen.length, p: new Out().all(w.pen.p).done() } }); }
  leave(ws) { const s = this.people.get(ws); if (!s) return; if (s.w) this.finish(ws, s, false); this.people.delete(ws); this.address(s.h).windows--; this.sums(this.people.size < 40); }
  webSocketClose(ws, code) { this.leave(ws); try { ws.close(code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code) ? code : 1000); } catch {} }
  webSocketError(ws) { this.leave(ws); }
  shut(ws, code, why) { this.leave(ws); try { ws.close(code, why); } catch {} }

  // ---------------------------------------------------------------- what people say
  async webSocketMessage(ws, data) {
    const s = this.people.get(ws), t = Date.now(); if (!s) return;
    s.rate = Math.min(60, s.rate + (t - s.rateAt) * 0.03) - 1; s.rateAt = t; if (s.rate < 0) return this.shut(ws, 1008, 'Too fast');
    try {
      if (typeof data !== 'string') { if (data.byteLength > 2048) return this.shut(ws, 1009, 'Too big'); const r = new In(new Uint8Array(data)); if (r.u() !== SAY.STEPS) throw new RangeError('what?'); this.steps(ws, s, r, t); return; }
      if (data.length > 8192) return this.shut(ws, 1009, 'Too big');
      const m = JSON.parse(data), hears = { look: this.look, start: this.start, end: this.end, drop: this.drop, undo: this.undo, home: this.home, report: this.report, key: this.key, erase: this.eraseOne, person: this.erasePerson, reports: this.reports, fine: this.fine };
      if (!m || !Object.hasOwn(hears, m.t)) throw new RangeError('what?'); await hears[m.t].call(this, ws, s, m, t); if (this.owed) this.sums();
    } catch (e) { if (e instanceof RangeError || e instanceof SyntaxError) this.shut(ws, 1007, 'That made no sense'); else { console.error(e); this.say(ws, { t: 'said', text: 'Something went wrong there. Sorry.' }); } }
  }
  say(ws, m) { try { ws.send(m instanceof Uint8Array ? m : JSON.stringify(m)); } catch {} }
  toAll(m) { const text = JSON.stringify(m); for (const ws of this.people.keys()) try { ws.send(text); } catch {} }
  now() { const b = this.book; return { lines: b.lines, length: Math.round(b.length), people: this.people.size, box: [b.x0, b.y0, b.x1, b.y1] }; }
  /** Tells everybody how many we are, at most once a second, less often in a crowd. What was left out is told with the next thing that happens. */
  sums(force = false, but = null) { const t = Date.now(); if (!force && t - this.counted < Math.max(1000, this.people.size * 2)) { this.owed = true; return; } this.counted = t; this.owed = false; const text = JSON.stringify({ t: 'now', ...this.now() }); for (const ws of this.people.keys()) if (ws !== but) try { ws.send(text); } catch {} }

  look(ws, s, { v, l, s: want }, t) {
    if (!Array.isArray(v) || v.length !== 4 || !whole(...v) || !LEVELS[l] || v[2] <= v[0] || v[3] <= v[1] || v.some(n => Math.abs(n) > LIMIT * 2) || !Array.isArray(want) || want.length % 3 || want.length > 600 || !whole(...want)) throw new RangeError('view');
    if (Math.max(v[2] - v[0], v[3] - v[1]) > WIDEST[l]) throw new RangeError('too wide');
    s.bytes = Math.min(3e6, s.bytes + (t - (s.bytesAt || t)) * 400); s.bytesAt = t; s.v = v; s.l = l; const { size } = LEVELS[l], got = []; let list = [], bytes = 0;
    const send = () => { if (list.length > 1) { this.say(ws, join(list)); s.bytes -= bytes; } list = [new Out().u(SAY.LINES).u(l).done()]; bytes = 0; }; send();
    for (let i = 0; i < want.length; i += 3) {
      const [x, y, seen] = [want[i], want[i + 1], want[i + 2]], sides = [x * size, y * size, (x + 1) * size, (y + 1) * size]; if (!touches(sides, v, INK + 1) || Math.abs(x * size) > LIMIT + 2 * size || Math.abs(y * size) > LIMIT + 2 * size) continue; if (s.bytes < 0) break;
      if (l || (Math.abs(x) < 2048 && Math.abs(y) < 2048)) for (const e of l ? this.coarse(l, x, y) : this.square(keyOf(x, y)).list) if (e.seq > seen && !e.gone) { list.push(e.bytes); bytes += e.bytes.length; if (bytes > 60000) send(); }
      got.push(x, y);
    }
    send(); this.say(ws, { t: 'seen', l, seq: this.book.seq, s: got }); this.save(ws, s); this.flush(t, ws);
  }

  start(ws, s, { r, f, x, y }, t) {
    if (!whole(r, f, x, y) || r < 1 || f < 0 || f >= 2 ** 44 || Math.max(Math.abs(x), Math.abs(y)) > LIMIT) throw new RangeError('start'); if (s.w) this.finish(ws, s);
    const a = this.address(s.h), no = why => this.say(ws, { t: 'no', r, why }); if (a.day !== today()) { a.day = today(); a.lines = 0; } if (!s.p) this.meet(s, a);
    if ((this.book.day === today() && this.book.drawn >= this.max.lines) || a.lines >= this.max.each) return no('full'); if (a.until > now()) return no('You can’t draw here until tomorrow.');
    const own = filled(s.ink, s.at, t), theirs = filled(a.ink, a.at, t, INK * this.max.tanks, REFILL * this.max.tanks), ink = Math.min(INK, Math.min(own, theirs) + GRACE); if (ink < LEAST) return no('wait');
    const live = this.lives.get(f), parent = live ? { x: live.x, y: live.y, p: live.pen.p, deep: live.deep } : f ? this.line(f) : { x: 0, y: 0, p: [], deep: 0 };
    if (!parent || parent.gone || nearest(parent, x, y).d > NEAR) return no('off');      // the one rule
    const key = keyOf(square(x), square(y)), sq = this.square(key), id = idOf(key, ++sq.next); if (live) live.kids = true;
    for (const [other, o] of this.people) if (o.last?.id === f && !o.last.built) { o.last.built = true; this.save(other, o); this.say(other, { t: 'built', id: f }); }
    s.w = { r, id, from: f, deep: parent.deep + 1, x, y, t0: t, kids: false, pen: new Pen(x, y, ink), had: own, sent: 0, heard: t }; s.ink = own; s.at = t; this.lives.set(id, s.w); this.save(ws, s); this.say(ws, { t: 'ok', r, id });
  }
  steps(ws, s, r, t) {
    const w = s.w; if (r.u() !== w?.r) return this.flush(t); const a = this.address(s.h), { pen } = w, before = pen.length; w.heard = t; let ok = true;
    while (ok && r.left) { const dx = r.s(), dy = r.s(); ok = pen.p.length / 2 < Math.min(POINTS, HASTE[0] + HASTE[1] * (t - w.t0) / 1000) && pen.step(dx, dy); }
    a.ink = filled(a.ink, a.at, t, INK * this.max.tanks, REFILL * this.max.tanks) - (pen.length - before); a.at = t;
    if (!ok || pen.dry || a.ink < -GRACE) return this.finish(ws, s);                      // out of ink, or out of line: the line ends here, whatever the browser thinks
    if (pen.length > before) this.save(ws, s); this.flush(t);
  }
  end(ws, s, { r }) { if (s.w && s.w.r === r) this.finish(ws, s); }
  drop(ws, s, { r }) { const { w } = s; if (!w || w.r !== r) return; if (w.kids) return this.finish(ws, s); this.settle(s, w.pen.length < SHORTEST ? 0 : w.pen.length); this.vanish(w); s.w = null; this.save(ws, s); }
  vanish(w) { this.lives.delete(w.id); const text = JSON.stringify({ t: 'gone', ids: [w.id] }); for (const [ws, s] of this.people) if (s.know.delete(w.id)) try { ws.send(text); } catch {} }
  settle(s, used) { s.ink = Math.max(0, filled(s.ink, s.at, s.w.t0) - used); s.at = Date.now(); }

  /** The pen is lifted, by its owner or by us: the line is tidied, kept and shown to everybody who can see it. */
  finish(ws, s, there = true) {
    const w = s.w, t = Date.now(), { pen } = w; s.w = null; this.lives.delete(w.id); const a = this.address(s.h);
    if (pen.length < SHORTEST && !w.kids) { this.vanish(w); if (there) { this.say(ws, { t: 'no', r: w.r }); this.save(ws, s); } return; }
    s.w = w; this.settle(s, Math.max(LEAST, pen.length)); s.w = null; a.lines++;
    const line = { id: w.id, seq: this.book.seq + 1, at: now(), from: w.from, deep: w.deep, x: w.x, y: w.y, p: tidy(pen.p) };
    try { this.draft(w.from); if (!s.p) this.meet(s, a); this.write(line, s.p); if (w.drafted) this.sql.exec('DELETE FROM draft WHERE id = ?', w.id); } catch (e) { console.error(e); this.vanish(w); if (there) { this.say(ws, { t: 'no', r: w.r, why: 'full' }); this.save(ws, s); } return; }
    const entry = pack(line).done(); this.done.push({ id: w.id, entry, box: boxOf(line), by: ws });
    if (there) { s.last = { id: w.id, at: t, built: w.kids }; this.say(ws, join([new Out().u(SAY.DONE).u(w.r).u(Math.round(s.ink)).done(), entry])); if (w.kids) this.say(ws, { t: 'built', id: w.id }); this.save(ws, s); }
    this.sums(this.people.size < 40); this.flush(t, null, !there || this.people.size < 60);
  }
  /** A line that others already built on is written down before it is finished, in case it never will be. */
  draft(id) { const w = this.lives.get(id); if (!w || w.drafted) return; w.drafted = true; let p = 0; for (const s of this.people.values()) if (s.w === w) p = s.p; this.sql.exec('INSERT OR REPLACE INTO draft VALUES (?, ?)', id, pack({ id, seq: 0, at: now(), from: w.from, deep: w.deep, x: w.x, y: w.y, p: tidy(w.pen.p) }, new Out().u(p)).done()); this.draft(w.from); }

  // ---------------------------------------------------------------- showing it while it's drawn
  wide({ v }) { const mx = (v[2] - v[0]) * 0.15, my = (v[3] - v[1]) * 0.15; return [v[0] - mx, v[1] - my, v[2] + mx, v[3] + my]; }
  /**
   * Everybody gets one message with all that is new in their view: finished lines first, then the steps of the others.
   * It goes out with the next thing anybody sends, so no timer is needed. The bigger the crowd, the less often.
   */
  flush(t, only = null, force = false) {
    if (!only && !force && t - this.flushed < Math.max(FLUSH, this.people.size * 1000 / SENDS)) return; const news = [], ended = only ? [] : this.done; if (!only) this.done = [];
    for (const w of this.lives.values()) {
      const { p } = w.pen; news.push({ w, box: boxOf({ x: w.x, y: w.y, p }), more: w.sent && p.length > w.sent ? new Out().u(w.id).u(w.sent / 2).u((p.length - w.sent) / 2).all(p.slice(w.sent)).done() : null, all: null });
    }
    for (const [ws, s] of only ? [[only, this.people.get(only)]] : this.people) {
      if (!s?.v) continue; const wide = this.wide(s), list = [], over = []; for (const d of ended) { const knew = s.know.delete(d.id); if (d.by !== ws && (knew || touches(d.box, wide))) over.push(d.entry); }
      if (s.l < 2) for (const n of news) {
        const { w } = n; if (s.w === w) continue; if (!touches(n.box, wide)) { s.know.delete(w.id); continue; }
        const b = s.know.has(w.id) && (w.sent || !w.pen.p.length) ? (only ? null : n.more) : (n.all ||= new Out().u(w.id).u(0).s(w.x).s(w.y).u((only ? w.sent : w.pen.p.length) / 2).all(only ? w.pen.p.slice(0, w.sent) : w.pen.p).done()); s.know.add(w.id); if (b) list.push(b);
      }
      if (list.length || over.length) this.say(ws, join([Uint8Array.of(SAY.LIVE, Math.min(127, over.length)), ...over.slice(0, 127), ...list])); if (over.length > 127) this.say(ws, join([Uint8Array.of(SAY.LINES, 0), ...over.slice(127)]));
    }
    if (only) return; this.flushed = t; for (const { w } of news) w.sent = w.pen.p.length;
    if (t - this.pointed > Math.max(FAR, this.people.size * 2)) { // where the others are drawing, for the arrows at the edge
      this.pointed = t; const out = new Out().u(SAY.PENS); for (const w of this.lives.values()) out.u(w.id).s(Math.round(w.pen.x / 64)).s(Math.round(w.pen.y / 64)); const all = out.done();
      for (const [ws, s] of this.people) if (s.v && news.some(({ w }) => s.w !== w && (s.l === 2 || w.pen.x < s.v[0] || w.pen.x > s.v[2] || w.pen.y < s.v[1] || w.pen.y > s.v[3] || !inside(w.pen, s.v)))) this.say(ws, all);
    }
    if (this.owed) this.sums(); for (const [ws, s] of this.people) if (s.w && t - s.w.heard > IDLE) return this.finish(ws, s);      // a pen that nobody has moved for a minute
  }

  // ---------------------------------------------------------------- the rest
  undo(ws, s, { id }, t) { const l = s.last; if (!l || l.id !== id || l.built || t - l.at > (UNDO + 5) * 1000) return; s.last = null; this.save(ws, s); this.erase([id]); }
  home(ws, s, { id }) {
    if (!whole(id)) throw new RangeError('line'); if (s.bytes < 0) return; const list = [new Out().u(SAY.HOME).done()]; let n = 0;
    for (let l = this.line(id); l && n < 4000; l = l.from ? this.line(l.from) : null) { const b = pack(l).done(); list.push(b); s.bytes -= b.length + 40; n++; } if (n) this.say(ws, join(list));
  }
  report(ws, s, { id }) {
    if (!whole(id)) throw new RangeError('line'); const l = this.line(id); if (!l || l.gone || s.told >= 20) return; s.told++;
    if (this.sql.exec('SELECT count(*) AS n FROM report').one().n < 500) this.sql.exec('INSERT INTO report VALUES (?, 1, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET n = n + 1', id, l.seq, l.x, l.y);
    this.say(ws, { t: 'said', text: 'Thank you. The owner will look at it.' }); for (const [o, p] of this.people) if (p.owner) this.reports(o, p);
  }

  async isOwner(key) { if (!this.env.ADMIN_KEY || typeof key !== 'string' || !key) return false; const [a, b] = await Promise.all([key, this.env.ADMIN_KEY].map(k => crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)))); return crypto.subtle.timingSafeEqual(a, b); }
  async key(ws, s, { k }) { const a = this.address(s.h); if (++a.tries > 10) return this.shut(ws, 1008, 'Too many keys'); s.owner = await this.isOwner(k); if (s.owner) a.tries = 0; if (this.people.has(ws)) { this.save(ws, s); this.say(ws, { t: 'owner', ok: s.owner }); } }
  reports(ws, s) { if (s.owner) this.say(ws, { t: 'reports', list: this.sql.exec('SELECT id, n, seq, x, y FROM report ORDER BY n DESC, seq DESC LIMIT 100').toArray() }); }
  fine(ws, s, { id }) { if (!s.owner || !whole(id)) return; this.sql.exec('DELETE FROM report WHERE id = ?', id); this.reports(ws, s); }
  eraseOne(ws, s, { id }) { if (!s.owner || !whole(id) || !this.line(id)) return; this.erase([id]); this.say(ws, { t: 'said', text: 'Erased.' }); this.reports(ws, s); }
  erasePerson(ws, s, { id }) {
    const p = s.owner && this.line(id) ? this.find(id).p : 0; if (!p) return; const ids = [];
    for (const { key, who } of this.sql.exec('SELECT key, who FROM part')) { const r = new In(new Uint8Array(who)); let i = key % PAGES * PAGE; while (r.left) { if (r.u() === p) ids.push([Math.floor(key / PAGES), i]); i++; } }
    const n = this.erase(ids.map(([k, i]) => this.square(k).list[i].id)), until = now() + DAY; this.sql.exec('UPDATE person SET until = ? WHERE p = ?', until, p);
    for (const [o, q] of [...this.people]) if (q.p === p) { this.address(q.h).until = until; if (q.w) { const { w } = q; q.w = null; this.save(o, q); this.vanish(w); this.say(o, { t: 'no', r: w.r, why: 'You can’t draw here until tomorrow.' }); } }
    this.say(ws, { t: 'said', text: `Erased ${n} ${n === 1 ? 'line' : 'lines'}.` }); this.reports(ws, s);
  }
  /** A person is a random number. The hash that leads to it is dropped after two weeks. */
  meet(s, a) {
    const day = today(), row = this.sql.exec('SELECT p, day, until FROM person WHERE hash = ?', s.h).toArray()[0]; s.p = row?.p || 1 + Math.floor(Math.random() * 2 ** 40); a.until = row?.until || 0;
    if (!row) this.sql.exec('INSERT INTO person VALUES (?, ?, ?, 0)', s.h, s.p, day); else if (row.day !== day) this.sql.exec('UPDATE person SET day = ? WHERE hash = ?', day, s.h); else return;
    this.ctx.storage.getAlarm().then(at => at === null && this.ctx.storage.setAlarm(Date.now() + DAY * 1000)).catch(() => {});
  }
  async alarm() { this.sql.exec('DELETE FROM person WHERE day < ?', today() - FORGET); if (this.sql.exec('SELECT hash FROM person LIMIT 1').toArray().length) await this.ctx.storage.setAlarm(Date.now() + DAY * 1000); }

  export() {
    const rows = this.sql.exec('SELECT key FROM part ORDER BY key').toArray().map(r => r.key), text = new TextEncoder(); let i = 0;
    return new Response(new ReadableStream({
      pull: c => {
        if (!i) c.enqueue(text.encode(`{"unit":"a quarter of a millimetre","seconds":"since ${new Date(SINCE * 1000).toISOString()}","lines":[\n`)); if (i >= rows.length) { c.enqueue(text.encode('\n]}\n')); return c.close(); }
        const { data } = this.sql.exec('SELECT data FROM part WHERE key = ?', rows[i]).one(), r = new In(new Uint8Array(data)), out = []; while (r.left) { r.u(); out.push(JSON.stringify(unpack(r))); } c.enqueue(text.encode((i++ ? ',\n' : '') + out.join(',\n')));
      },
    }), { headers: { ...headers, 'content-type': 'application/json; charset=utf-8' } });
  }
}
const inside = (p, v) => p.x >= v[0] && p.x <= v[2] && p.y >= v[1] && p.y <= v[3];
