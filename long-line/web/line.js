// Where the line comes from. Online speaks to the server. Solo is the same thing
// for a copy of this page that has no server: it keeps a line in this browser.
export const SPEC = { ink: 900, height: 1000, margin: 30, back: 160, step: 60, maxSteps: 840 };
export const CHUNK = 50;

/** The same rules the server applies, so your own drawing appears without waiting. */
export class Pen {
  constructor(at) { this.start = { ...at }; this.at = { ...at }; this.ink = SPEC.ink; this.steps = []; }
  to(x, y) {
    if (this.ink <= 0 || this.steps.length >= SPEC.maxSteps) return [];
    x = Math.max(Math.round(x), this.start.x - SPEC.back, 0); y = Math.max(SPEC.margin, Math.min(SPEC.height - SPEC.margin, Math.round(y)));
    let dx = x - this.at.x, dy = y - this.at.y; if (!dx && !dy) return [];
    let d = Math.hypot(dx, dy); if (d > this.ink) { const k = this.ink / d; dx = Math.trunc(dx * k); dy = Math.trunc(dy * k); d = this.ink; }
    this.ink -= d; if (!dx && !dy) return []; this.at.x += dx; this.at.y += dy; this.steps.push(dx, dy); return [dx, dy];
  }
  finish() { const s = this.start.x + SPEC.step - this.at.x; if (s > 0) { this.at.x += s; this.steps.push(s, 0); } return this.steps; }
}

const point = p => ({ x: p.x ?? p.X, y: p.y ?? p.Y });

export class Online {
  constructor(hear) { this.hear = hear; this.wait = 500; }
  async open() { const r = await fetch('api/line', { cache: 'no-store' }); if (!r.ok || !/json/.test(r.headers.get('content-type'))) throw new Error('no server'); const d = await r.json(); this.connect(); return { count: d.count, end: point(d.end), length: d.length, pages: d.pages }; }
  async pages() { return (await (await fetch('api/line', { cache: 'no-store' })).json()).pages; }
  async chunk(k, last) { const r = await fetch(`api/chunk/${k}`, last ? { cache: 'no-store' } : {}); if (!r.ok) return null; const c = await r.json(); return { start: point(c.start), bits: c.bits }; }
  connect() {
    const ws = this.ws = new WebSocket(new URL('live', location.href.replace(/^http/, 'ws')));
    ws.onmessage = e => { this.wait = 500; const m = JSON.parse(e.data); if (m.end) m.end = point(m.end); this.hear(m); };
    ws.onclose = () => { this.hear({ t: 'lost' }); setTimeout(() => this.connect(), this.wait *= 1.6 + Math.random() * 0.4); if (this.wait > 20000) this.wait = 20000; };
  }
  say(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
}

export class Solo {
  constructor(hear) { this.hear = hear; this.solo = true; }
  async open() {
    let own = []; try { own = JSON.parse(localStorage.getItem('long-line-solo') || '[]'); } catch {}
    const book = Object.values(await (await fetch('doodles.json')).json()); let s = 7; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
    this.bits = []; this.starts = []; this.end = { x: 0, y: 500 }; this.length = 0; const day = Math.floor(Date.now() / 1000) - 90000;
    let last = null; for (let i = 0; i < 64; i++) { let p; do p = book[Math.floor(rnd() * book.length)]; while (p === last); last = p; const off = (500 - this.end.y) / 2; this.push({ n: i + 1, at: day + i * 1300, p: [36, Math.round(off + (rnd() - 0.5) * 90), ...p] }); }
    this.given = this.bits.length; for (const b of own) this.push({ n: this.bits.length + 1, at: b.at, p: b.p });
    setTimeout(() => this.hear({ t: 'hi', count: this.bits.length, end: { ...this.end }, length: this.length, here: 1, waiting: 0 }), 0);
    return { count: this.bits.length, end: { ...this.end }, length: this.length, pages: await this.pages() };
  }
  push(b) { this.starts.push({ ...this.end }); this.bits.push(b); for (let i = 0; i < b.p.length; i += 2) { this.end.x += b.p[i]; this.end.y += b.p[i + 1]; this.length += Math.hypot(b.p[i], b.p[i + 1]); } }
  async pages() { return this.starts.filter((_, i) => i % CHUNK === 0).map(p => p.x); }
  async chunk(k) { const f = k * CHUNK; return f < this.bits.length ? { start: this.starts[f], bits: this.bits.slice(f, f + CHUNK) } : null; }
  say(m) {
    if (m.t === 'join') { this.pen = new Pen(this.end); this.begun = false; this.hear({ t: 'turn' }); this.hear({ t: 'go', wait: 60000, draw: 10000 }); this.timer = setTimeout(() => this.stop(), 60000); }
    if (m.t === 'pts' && this.pen) { if (!this.begun) { this.begun = true; clearTimeout(this.timer); this.timer = setTimeout(() => this.stop(), 10000); } const from = this.pen.steps.length; for (let i = 0; i < m.p.length; i += 2) this.pen.to(this.pen.at.x + m.p[i], this.pen.at.y + m.p[i + 1]); this.hear({ t: 'pts', p: this.pen.steps.slice(from) }); if (this.pen.ink <= 0) this.stop(); }
    if (m.t === 'done' || m.t === 'leave') this.stop();
  }
  stop() {
    clearTimeout(this.timer); const pen = this.pen; this.pen = null; if (!pen) return;
    if (!pen.steps.length) return this.hear({ t: 'skip' });
    const from = pen.steps.length; pen.finish(); if (pen.steps.length > from) this.hear({ t: 'pts', p: pen.steps.slice(from) });
    const b = { n: this.bits.length + 1, at: Math.floor(Date.now() / 1000), p: pen.steps }; this.push(b);
    try { localStorage.setItem('long-line-solo', JSON.stringify(this.bits.slice(this.given).slice(-400))); } catch {}
    this.hear({ t: 'end', n: b.n, at: b.at, length: this.length }); this.hear({ t: 'yours', n: b.n });
  }
}
