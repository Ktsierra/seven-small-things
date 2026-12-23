// The line to the server: leaderboards and live races. Shared by First Steps and Unrideable.
// Where the server is comes from <meta name="server">. Without one, everything here stays quiet.
const base = document.querySelector('meta[name="server"]')?.content || '';
export const SERVER = base && new URL(base, location.href).href.replace(/\/$/, '');
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
let secret = store.get('player'); if (!/^[a-z0-9]{32}$/.test(secret || '')) { secret = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); store.set('player', secret); }

export const player = { get name() { return store.get('name') || ''; }, set name(n) { store.set('name', n.trim().slice(0, 16)); } };
export const newRoom = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

const url = (game, course, room) => `${SERVER}/api/arena/${game}/${course}${room ? '/' + room : ''}`;
async function ask(where, body) {
  const r = await fetch(where, body ? { method: 'POST', body: JSON.stringify({ id: secret, name: player.name, ...body }) } : {}); let d = null; try { d = await r.json(); } catch {}
  if (!r.ok) throw new Error(d?.error || 'The server isn’t answering.'); return d;
}
export const boards = (game, course, room) => ask(url(game, course, room));
export const post = (game, course, room, code) => ask(url(game, course, room), { code });

/** A live connection to one course. hear(message) gets everything the server says, and { t: 'lost' } when it stops talking. */
export class Line {
  constructor(game, course, room, hear) { Object.assign(this, { game, course, room, hear, off: 0, wait: 400, who: '', entry: null }); this.open(); }
  open() {
    if (this.closed) return; const ws = this.ws = new WebSocket(url(this.game, this.course, this.room).replace(/^http/, 'ws') + `?id=${secret}`); let heard = Date.now();
    ws.onopen = () => { this.beat = setInterval(() => { if (Date.now() - heard > 45_000) return ws.close(); ws.send('ping'); }, 15_000); };
    ws.onmessage = e => {
      heard = Date.now(); if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.now) this.off = m.now - Date.now();
      if (m.t === 'hello') { this.who = m.who; this.wait = 400; if (this.entry) this.enter(this.entry, this.own); }        // back again: get back on the grid
      if (m.t === 'race' && m.field.some(f => f.live && f.who === this.who)) this.entry = null;
      this.hear(m);
    };
    ws.onclose = () => { clearInterval(this.beat); if (this.closed) return; this.hear({ t: 'lost' }); setTimeout(() => this.open(), this.wait); this.wait = Math.min(15_000, this.wait * 2); };
  }
  say(m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  /** own: whether it may go on the leaderboard as yours */
  enter(code, own = true) { this.entry = code; this.own = own; this.say({ t: 'enter', code, own, name: player.name }); }
  leave() { this.entry = null; this.say({ t: 'leave' }); }
  close() { this.closed = true; clearInterval(this.beat); this.ws.close(); }
  /** The server's clock, as well as we know it. */
  get now() { return Date.now() + this.off; }
}
