// One arena is one course of one game: its leaderboard, and its races.
//
// A race is only a list of entries and a moment to start. Everybody's page rides all of them
// itself, and because the sums are identical everywhere, everybody sees the same race. So nothing
// is sent while it runs, and this object can sleep.
import { DurableObject } from 'cloudflare:workers';
import { GAMES } from './games.js';
import { tidyName } from './names.js';


const KEEP = 60 * 24 * 60 * 60_000, LINGER = 4 * 24 * 60 * 60_000, TOP = 25;
const json = (data, status = 200) => Response.json(data, { status, headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' } });
const week = (t = Date.now()) => Math.floor((t / 86_400_000 + 3) / 7);                       // weeks start on Monday, UTC
const digest = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 9).map(b => b.toString(16).padStart(2, '0')).join('');

/** The first half of an address like 2001:db8::1, which is what one connection gets to itself. */
const street = a => { const [l, r = ''] = a.toLowerCase().split('::'), h = l ? l.split(':') : [], t = r ? r.split(':') : []; return (a.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h).slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':'); };
/** The body, or null as soon as it turns out to be more than it should be. */
async function small(request, most) { if (+request.headers.get('content-length') > most) return null; if (!request.body) return ''; const d = new TextDecoder(); let s = '', n = 0; for await (const c of request.body) { if ((n += c.length) > most) return null; s += d.decode(c, { stream: true }); } return s + d.decode(); }

export class Arena extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.hits = new Map(); this.gather = +env.GATHER || 15_000; this.hurry = this.gather / 3;        // time to line up, and what's left of it once everybody has
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));             // answered without waking up
    this.made = !!this.sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'facts'").toArray().length;
  }
  /** Nothing is stored until somebody plays here, so looking at a made-up room doesn't leave one behind. */
  make() {
    if (this.made) return; this.made = true; this.sql.exec(`
      CREATE TABLE IF NOT EXISTS best (span INTEGER, who TEXT, name TEXT, code TEXT, metres REAL, time REAL, won INTEGER, score REAL, at INTEGER, design TEXT, PRIMARY KEY (span, who)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS best_score ON best (span, score DESC); CREATE INDEX IF NOT EXISTS best_design ON best (span, design);
      CREATE TABLE IF NOT EXISTS seen (code TEXT PRIMARY KEY, metres REAL, time REAL, won INTEGER, score REAL, at INTEGER) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS grid (who TEXT PRIMARY KEY, name TEXT, code TEXT, metres REAL, time REAL, won INTEGER, score REAL, at INTEGER) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS facts (k TEXT PRIMARY KEY, v) WITHOUT ROWID;`);
  }
  fact(k, v) { if (v === undefined) return this.sql.exec('SELECT v FROM facts WHERE k = ?', k).toArray()[0]?.v; this.sql.exec('INSERT OR REPLACE INTO facts VALUES (?, ?)', k, v); return v; }

  async fetch(request) {
    const url = new URL(request.url), [, , , game, course, room = ''] = url.pathname.split('/'); this.game = game; this.course = course;
    if (request.method === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST' } });
    if (request.method === 'GET' && !this.made && !request.headers.has('upgrade')) return json({ board: [], week: [], now: Date.now(), at: 0, here: 0, total: 0, in: 0, field: [] });
    this.make(); if (!this.fact('where')) { this.fact('where', `${game}/${course}`); if (room) { this.fact('room', room); await this.ctx.storage.setAlarm(Date.now() + LINGER); } }
    // a home has one old-style address, but a whole street of new ones, so those count by the street
    const from = request.headers.get('cf-connecting-ip') || '?', ip = await digest('address ' + (from.includes(':') ? street(from) : from));
    if (request.headers.get('upgrade') === 'websocket') {
      if (this.ctx.getWebSockets(ip).length >= 40) return new Response('Too many windows open.', { status: 429 });
      const id = url.searchParams.get('id') || ''; if (!/^[a-z0-9]{16,40}$/.test(id)) return new Response('Who?', { status: 400 });
      const [mine, theirs] = Object.values(new WebSocketPair()), who = await digest('player ' + id); this.ctx.acceptWebSocket(theirs, [ip]); theirs.serializeAttachment({ who, ip });
      theirs.send(JSON.stringify({ t: 'hello', who, ...this.now() })); this.count(); return new Response(null, { status: 101, webSocket: mine });
    }
    if (request.method === 'POST') {
      const body = await small(request, 9000); if (body === null) return json({ error: 'That’s too much.' }, 413); let m; try { m = JSON.parse(body); } catch { return json({ error: 'What?' }, 400); }
      if (m.do === 'erase') { if (!this.env.ADMIN_KEY || m.key !== this.env.ADMIN_KEY) return json({ error: 'Not yours to erase.' }, 403); this.sql.exec('DELETE FROM best WHERE who = ?', String(m.who)); return json({ ok: true }); }
      if (!/^[a-z0-9]{16,40}$/.test(m.id || '')) return json({ error: 'Who?' }, 400); if (!this.may(ip)) return json({ error: 'Slow down a little.' }, 429);
      const who = await digest('player ' + m.id), run = this.run(m.code); if (!run) return json({ error: 'That one doesn’t get anywhere.' }, 422); const d = this.post(who, tidyName(m.name), run); return json(d, d.error ? 409 : 200);
    }
    return json({ board: this.board(), week: this.board(week()), ...this.now() });
  }

  /** At most a burst of ten, then one every three seconds. Running somebody's bicycle isn't free. */
  may(ip) { const t = Date.now(), h = this.hits.get(ip) || { n: 10, t }; h.n = Math.min(10, h.n + (t - h.t) / 3000); h.t = t; if (this.hits.size > 5000) this.hits.clear(); this.hits.set(ip, h); if (h.n < 1) return false; h.n--; return true; }

  run(code) {
    const G = GAMES[this.game]; if (typeof code !== 'string' || code.length > G.longest) return null; code = code.replace(/^#/, ''); if (!/^[0-9a-zA-Z-]+$/.test(code)) return null; try { code = G.tidy(code); } catch { return null; } if (!code || code.length > G.longest) return null;          // one way to write each drawing
    const known = this.sql.exec('SELECT * FROM seen WHERE code = ?', code).toArray()[0]; if (known) return known.score > 0 ? { ...known, won: !!known.won } : null;
    let r = null; try { r = G.run(code, this.course); } catch { /* a drawing that breaks the simulation gets nowhere */ }
    this.sql.exec('INSERT OR REPLACE INTO seen VALUES (?, ?, ?, ?, ?, ?)', code, r?.metres || 0, r?.time || 0, r?.won ? 1 : 0, r?.score || 0, Date.now()); return r && { code, ...r };
  }

  post(who, name, r) {
    const design = GAMES[this.game].design(r.code); if (GAMES[this.game].ours.has(design)) return { error: 'That one’s ours. Draw your own to get on the leaderboard.' };
    const first = this.sql.exec('SELECT name FROM best WHERE span = 0 AND design = ? AND who != ?', design, who).toArray()[0]; if (first) return { error: `That’s ${first.name}’s, line for line. Change something to make it yours.` };
    const before = this.sql.exec('SELECT score FROM best WHERE span = 0 AND who = ?', who).toArray()[0]?.score ?? -1; 
    for (const span of [0, week()]) { const old = this.sql.exec('SELECT score, name FROM best WHERE span = ? AND who = ?', span, who).toArray()[0]; if (old && old.score >= r.score) { if (old.name !== name) { this.sql.exec('UPDATE best SET name = ? WHERE span = ? AND who = ?', name, span, who); } continue; } this.sql.exec('INSERT OR REPLACE INTO best VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', span, who, name, r.code, r.metres, r.time, r.won ? 1 : 0, r.score, Date.now(), design); }
    const mine = this.sql.exec('SELECT score FROM best WHERE span = 0 AND who = ?', who).one().score, rank = 1 + this.sql.exec('SELECT COUNT(*) n FROM best WHERE span = 0 AND score > ?', mine).one().n;
    return { who, rank, total: this.total(), improved: r.score > before, metres: r.metres, time: r.time, won: r.won, name };
  }
  total() { return this.sql.exec('SELECT COUNT(*) n FROM best WHERE span = 0').one().n; }
  board(span = 0) { return this.sql.exec('SELECT who, name, code, metres, time, won FROM best WHERE span = ? ORDER BY score DESC, at LIMIT ?', span, TOP).toArray().map(r => ({ ...r, won: !!r.won })); }

  // ---------------------------------------------------------------- races
  now() { return { now: Date.now(), at: this.fact('at') || 0, here: this.ctx.getWebSockets().length, total: this.total(), in: this.sql.exec('SELECT COUNT(*) n FROM grid').one().n, field: this.sql.exec('SELECT who, name, code FROM grid ORDER BY at LIMIT 12').toArray() }; }
  /** Who's lined up. In a crowd you hear about the first dozen, and always about yourself. */
  lineup() { const m = { t: 'grid', ...this.now() }, all = this.ctx.getWebSockets(); if (m.in <= 12) return this.tell(m, all); const shown = new Set(m.field.map(f => f.who)), s = JSON.stringify(m); for (const ws of all) { const { who } = ws.deserializeAttachment(), me = shown.has(who) ? null : this.sql.exec('SELECT who, name, code FROM grid WHERE who = ?', who).toArray()[0]; try { ws.send(me ? JSON.stringify({ ...m, field: [...m.field, me] }) : s); } catch { /* on its way out */ } } }
  tell(m, to = this.ctx.getWebSockets()) { const s = JSON.stringify(m); for (const ws of to) try { ws.send(s); } catch { /* on its way out */ } }
  /** How many are here. The bigger the crowd, the less one more matters. */
  count(all = this.ctx.getWebSockets()) { const n = all.length; if (n % Math.ceil(n / 25 || 1) === 0) this.tell({ t: 'here', here: n }, all); }

  async webSocketMessage(ws, raw) {
    const me = ws.deserializeAttachment(); if (typeof raw !== 'string' || raw.length > 9000) return ws.close(1009, 'Too much.'); let m; try { m = JSON.parse(raw); } catch { return; }
    [this.game, this.course] = this.fact('where').split('/');                                   // may have been asleep since
    if (m.t === 'enter') {
      if (!this.may(me.ip)) return ws.send(JSON.stringify({ t: 'no', why: 'Slow down a little.' }));
      const r = this.run(m.code); if (!r) return ws.send(JSON.stringify({ t: 'no', why: 'That one doesn’t get anywhere. It can’t race yet.' }));
      if (this.sql.exec('SELECT COUNT(*) n FROM grid').one().n >= 200) return ws.send(JSON.stringify({ t: 'no', why: 'This race is full. The next one is in a moment.' }));
      const name = tidyName(m.name); this.sql.exec('INSERT OR REPLACE INTO grid VALUES (?, ?, ?, ?, ?, ?, ?, ?)', me.who, name, r.code, r.metres, r.time, r.won ? 1 : 0, r.score, Date.now()); if (m.own !== false) this.post(me.who, name, r);        // somebody else's bicycle can race, but isn't yours to post
      let at = this.fact('at') || 0; const alone = this.sql.exec('SELECT COUNT(*) n FROM grid').one().n < 2;
      if (this.fact('room') && alone) return this.lineup();             // your friend may still be drawing
      if (at && at <= Date.now() && at > Date.now() - 60_000) return this.lineup();        // the gun is going off right now, and you're in
      if (at < Date.now()) at = Date.now() + (this.fact('room') ? this.hurry * 2 : this.gather);
      const waiting = new Set(this.ctx.getWebSockets().map(s => s.deserializeAttachment().who)), inn = this.sql.exec('SELECT who FROM grid').toArray().length; if (inn > 1 && inn >= waiting.size) at = Math.min(at, Date.now() + this.hurry);        // everybody's ready
      this.fact('at', at); await this.ctx.storage.setAlarm(at); this.lineup();
    }
    if (m.t === 'leave') await this.leave(me.who);
  }
  async leave(who) { const n = this.sql.exec('DELETE FROM grid WHERE who = ?', who).rowsWritten; if (!n) return; if (this.sql.exec('SELECT COUNT(*) n FROM grid').one().n < (this.fact('room') ? 2 : 1)) { this.fact('at', 0); this.fact('room') ? await this.ctx.storage.setAlarm(Date.now() + LINGER) : await this.ctx.storage.deleteAlarm(); } this.lineup(); }
  async webSocketClose(ws) { const { who } = ws.deserializeAttachment() || {}; const others = this.ctx.getWebSockets().filter(s => s !== ws); if (who && !others.some(s => s.deserializeAttachment().who === who)) await this.leave(who); this.count(others); }
  webSocketError(ws) { return this.webSocketClose(ws); }

  /** Off they go. Big fields are split into heats; small ones get company from the leaderboard. */
  async alarm() {
    if (!this.made) return; const room = this.fact('room');
    if (room && !this.fact('at')) { // a private room that nobody has raced in for days is forgotten altogether
      if (this.ctx.getWebSockets().length) return this.ctx.storage.setAlarm(Date.now() + LINGER); await this.ctx.storage.deleteAll(); this.made = false; return;
    }
    if (room) await this.ctx.storage.setAlarm(Date.now() + LINGER);
    [this.game, this.course] = this.fact('where').split('/'); const G = GAMES[this.game], entries = this.sql.exec('SELECT * FROM grid ORDER BY score DESC').toArray(); this.sql.exec('DELETE FROM grid'); this.fact('at', 0);
    if (entries.length) {
      const id = (this.fact('race') || 0) + 1; this.fact('race', id); const count = Math.ceil(entries.length / G.lanes), heats = Array.from({ length: count }, () => []); entries.forEach((e, i) => heats[i % count].push(e));
      heats.forEach((heat, h) => { const field = [...heat.map(e => ({ who: e.who, name: e.name, code: e.code, metres: e.metres, time: e.time, won: !!e.won, live: true })), ...this.company(heat, Math.min(G.lanes, 5) - heat.length)].sort((a, b) => score(b) - score(a)), msg = { t: 'race', id: `${id}.${h}`, now: Date.now(), at: Date.now() + 3500, field };
        const in_ = new Set(heat.map(e => e.who)); this.tell(msg, this.ctx.getWebSockets().filter(s => { const w = s.deserializeAttachment().who; return in_.has(w) || (h === 0 && !entries.some(e => e.who === w)); })); });
      this.lineup();
    }
    // old attempts and old weeks don't have to be kept
    if (Math.random() < 0.05) { this.sql.exec('DELETE FROM seen WHERE at < ?', Date.now() - KEEP); this.sql.exec('DELETE FROM best WHERE span > 0 AND span < ?', week() - 1); }
  }
  /** Riders off the leaderboard, picked around the level of the people racing. They're labelled as records, not as people. */
  company(heat, n) {
    if (n <= 0) return []; const mid = heat[Math.floor(heat.length / 2)].score, not = new Set(heat.map(e => e.who)), codes = new Set(heat.map(e => e.code));
    const near = [...this.sql.exec('SELECT * FROM best WHERE span = 0 AND score >= ? ORDER BY score ASC LIMIT 12', mid), ...this.sql.exec('SELECT * FROM best WHERE span = 0 AND score < ? ORDER BY score DESC LIMIT 12', mid)].filter(r => !not.has(r.who) && !codes.has(r.code));
    for (let i = near.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [near[i], near[j]] = [near[j], near[i]]; } const some = near.slice(0, n).map(e => ({ who: e.who, name: e.name, code: e.code, metres: e.metres, time: e.time, won: !!e.won, live: false })); if (this.fact('room') && heat.length > 1) return some;
    // nobody has ridden here yet? Then ours come along
    for (const [name, code] of [...GAMES[this.game].house(this.course)].sort(() => Math.random() - 0.5)) { if (some.length >= Math.min(n, 3)) break; const r = !codes.has(code) && this.run(code); if (r) some.push({ who: '', name, code, metres: r.metres, time: r.time, won: r.won, live: false, ours: true }); } return some;
  }
}
const score = r => (r.won ? 100000 - r.time : r.metres);
