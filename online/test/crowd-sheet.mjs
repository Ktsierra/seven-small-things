// Fills the sheet of The Long Line with robots, to see how it holds up:
//   node test/crowd-sheet.mjs [--draw 50] [--watch 300] [--for 30] [--url http://localhost:8787]
// Without --url it starts its own server. sheet.test.js borrows `serve` and `Person` from here.
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { In, INK, LEVELS, Out, SAY, unpack } from '../../long-line/web/rules.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))); export const wait = ms => new Promise(r => setTimeout(r, ms));

/** wrangler dev, from a copy: then somebody saving a file or building again doesn't restart it halfway. */
export async function serve({ port = 8792, keep = null, vars = {} } = {}) {
  if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) throw new Error(`something is already running on port ${port}`);
  const dir = mkdtempSync(path.join(tmpdir(), 'sheet-')), state = keep || path.join(dir, 'state');
  for (const f of ['src', 'public', 'wrangler.jsonc', 'package.json']) cpSync(path.join(root, f), path.join(dir, f), { recursive: true }); symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'));
  const child = spawn('npx', ['wrangler', 'dev', '--port', port, '--ip', '127.0.0.1', '--inspector-port', port + 1000, '--persist-to', state, '--show-interactive-dev-session=false', ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { cwd: dir, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', NO_PROXY: '*' } });
  for (const why of ['SIGINT', 'SIGTERM']) process.once(why, () => process.exit(1)); process.once('exit', () => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} });
  let log = ''; child.stdout.on('data', d => { log += d; }); child.stderr.on('data', d => { log += d; }); const url = `http://127.0.0.1:${port}`;
  const stop = async (signal = 'SIGTERM') => { const gone = new Promise(r => child.once('exit', r)); try { process.kill(-child.pid, signal); } catch {} await Promise.race([gone, wait(5000)]); try { process.kill(-child.pid, 'SIGKILL'); } catch {} await wait(300); rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); };
  for (let i = 0; i < 160; i++) { await wait(250); try { const r = await fetch(url + '/api/sheet'); if (r.ok) { await r.json(); return { url, stop, log: () => log }; } } catch {} if (child.exitCode !== null) break; }
  await stop(); throw new Error('wrangler did not start:\n' + log);
}

/** One visitor, as small as possible: connects, looks, draws and remembers what it is told. */
export class Person {
  constructor(url) {
    this.lines = new Map(); this.lives = new Map(); this.got = { messages: 0, bytes: 0 }; this.waits = []; this.ref = 0; this.pens = [];
    this.ws = new WebSocket(url.replace(/^http/, 'ws') + '/api/sheet'); this.ws.binaryType = 'arraybuffer'; this.open = new Promise((ok, no) => { this.ws.onopen = ok; this.ws.onerror = () => no(new Error('refused')); }); this.closed = new Promise(r => { this.ws.onclose = r; });
    this.ws.onmessage = ({ data }) => {
      this.got.messages++; this.got.bytes += data.length || data.byteLength; let m;
      if (typeof data === 'string') { if (data === 'o') return; m = JSON.parse(data); if (m.t === 'gone') for (const id of m.ids) { this.lines.delete(id); this.lives.delete(id); } if (m.t === 'hi' || m.t === 'now') this.sums = m; }
      else {
        const r = new In(new Uint8Array(data)), what = r.u();
        if (what === SAY.LINES) { m = { t: 'lines', level: r.u(), lines: [] }; while (r.left) { const l = unpack(r); m.lines.push(l); this.lines.set(l.id, l); } }
        else if (what === SAY.LIVE) { m = { t: 'live', ids: [] }; for (let n = r.u(); n > 0; n--) { const line = unpack(r); this.lines.set(line.id, line); this.lives.delete(line.id); this.heard({ t: 'done', line }); } while (r.left) { const id = r.u(), from = r.u(); let v = this.lives.get(id); if (!from) this.lives.set(id, v = { id, x: r.s(), y: r.s(), p: [] }); const p = r.steps(r.u()); if (!v || v.p.length !== from * 2) { this.torn = true; continue; } v.p.push(...p); m.ids.push(id); this.onlive?.(v, p); } }
        else if (what === SAY.DONE) { m = { t: 'done', ref: r.u(), ink: r.u(), line: unpack(r) }; this.lines.set(m.line.id, m.line); this.lives.delete(m.line.id); }
        else if (what === SAY.PENS) { this.pens = []; while (r.left) this.pens.push({ id: r.u(), x: r.s() * 64, y: r.s() * 64 }); m = { t: 'pens' }; }
        else if (what === SAY.HOME) { m = { t: 'home', lines: [] }; while (r.left) m.lines.push(unpack(r)); }
      }
      this.heard(m);
    };
  }
  heard(m) { this.waits = this.waits.filter(w => { if (!w.is(m)) return true; w.ok(m); return false; }); }
  /** Waits for a message, from now on. */
  hear(is, ms = 4000) { const f = typeof is === 'string' ? m => m.t === is : is; return new Promise((ok, no) => { const w = { is: f, ok }; this.waits.push(w); setTimeout(() => { if (this.waits.includes(w)) no(new Error('never heard ' + is)); }, ms).unref?.(); }); }
  say(m) { this.ws.send(typeof m === 'string' || m instanceof Uint8Array ? m : JSON.stringify(m)); }
  look(box = [-6000, -4000, 6000, 4000], level = 0, seen = -1) { const { size } = LEVELS[level], s = []; for (let i = Math.floor((box[0] - INK) / size); i <= Math.floor((box[2] + INK) / size); i++) for (let j = Math.floor((box[1] - INK) / size); j <= Math.floor((box[3] + INK) / size); j++) s.push(i, j, seen); const h = this.hear('seen', 15000); this.say({ t: 'look', v: box, l: level, s }); return h; }
  start(from, x, y) { this.say({ t: 'start', r: ++this.ref, f: from, x, y }); return this.ref; }
  steps(p, ref = this.ref) { this.say(new Out().u(SAY.STEPS).u(ref).all(p).done()); }
  end(ref = this.ref) { this.say({ t: 'end', r: ref }); setTimeout(() => { if (this.ws.readyState === 1) this.steps([]); }, 250).unref?.(); }
  /** A whole line at once. Gives back what the server made of it. */
  async draw(from, x, y, p) { const ref = this.start(from, x, y), h = this.hear(m => (m.t === 'done' && m.ref === ref) || (m.t === 'no' && m.r === ref)); for (let i = 0; i < p.length; i += 100) this.steps(p.slice(i, i + 100)); this.end(); return h; }
  close() { this.ws.close(); return this.closed; }
}

async function crowd() {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }, DRAW = +arg('draw', 50), WATCH = +arg('watch', 300), FOR = +arg('for', 30);
  const own = arg('url') ? null : await serve({ port: 8795, vars: { SHEET_WINDOWS: 5000, SHEET_TANKS: 5000, SHEET_LINES_EACH: 1e6 } }), url = arg('url', own?.url); const late = [], born = new Map(); let sent = 0, drawn = 0, refused = 0, lost = 0, running = true;
  const watchers = [], robots = []; for (let i = 0; i < WATCH; i++) { const p = new Person(url); watchers.push(p); p.closed.then(() => { if (running) lost++; }); if (i % 25 === 24) await Promise.all(watchers.map(w => w.open)); }
  await Promise.all(watchers.map(w => w.open)); await Promise.all(watchers.map((w, i) => w.look(i % 3 ? [-7000, -4000, 7000, 4000] : [i * 40 - 16000, -9000, i * 40 - 4000, 1000])));
  for (let i = 0; i < DRAW; i++) { const p = new Person(url); await p.open; await p.look(); robots.push(p); p.closed.then(() => { if (running) lost++; }); }
  // how late: from a robot sending its steps until a watcher has them, on one clock because it is all one machine
  for (const w of watchers) w.onlive = v => { const t = born.get(v.x + ',' + v.y); if (!t) return; let n = v.p.length / 2; for (const [k, at] of t) if (k === n) { late.push(performance.now() - at); break; } };
  const until = performance.now() + FOR * 1000, before = [...watchers, ...robots].reduce((a, p) => a + p.got.messages, 0), bytes = [...watchers, ...robots].reduce((a, p) => a + p.got.bytes, 0), t0 = performance.now();
  await Promise.all(robots.map(async (p, i) => {
    await wait(Math.random() * 1500);
    while (performance.now() < until) {
      const all = [...p.lines.values()], l = all[Math.floor(Math.random() * all.length)]; let { x, y } = l; const n = Math.floor(Math.random() * l.p.length / 2); for (let k = 0; k < n; k++) { x += l.p[k * 2]; y += l.p[k * 2 + 1]; }
      let a = Math.random() * 7, turn = 0, k = 0; const ref = p.start(l.id, x, y), times = [], end = p.hear(m => (m.t === 'done' && m.ref === ref) || (m.t === 'no' && m.r === ref), 20000).catch(() => ({ t: 'no' })); born.set(x + ',' + y, times); sent++;
      for (let b = 0; b < 28 + Math.random() * 30; b++) { const s = []; for (let q = 0; q < 5; q++) { turn = turn * 0.9 + (Math.random() - 0.5) * 0.25; a += turn; s.push(Math.round(Math.cos(a) * 24), Math.round(Math.sin(a) * 24)); k++; } times.push([k, performance.now()]); p.steps(s); sent++; await wait(86 + Math.random() * 8); }
      p.steps([]); p.end(); sent += 2; const m = await end; if (m.t === 'done') drawn++; else refused++; await wait(1500 + Math.random() * 6000); void i;
    }
  }));
  const secs = (performance.now() - t0) / 1000, all = [...watchers, ...robots], got = all.reduce((a, p) => a + p.got.messages, 0) - before, more = all.reduce((a, p) => a + p.got.bytes, 0) - bytes; late.sort((a, b) => a - b); const at = q => Math.round(late[Math.floor(late.length * q)] ?? NaN); running = false;
  console.log(`${DRAW} drawing, ${WATCH} watching, for ${Math.round(secs)} s on one machine\n  ${drawn} lines drawn, ${refused} refused, ${lost} connections lost, ${all.filter(p => p.torn).length} saw a gap\n  steps to screen: median ${at(0.5)} ms, 95% within ${at(0.95)} ms, 99% within ${at(0.99)} ms (${late.length} measured)\n  in: ${Math.round(sent / secs)} messages a second. Out: ${Math.round(got / secs)} a second, ${(got / secs / all.length).toFixed(1)} per person, ${Math.round(more / secs / all.length / 102.4) / 10} KB/s per person`);
  for (const p of all) p.ws.close(); await own?.stop(); process.exit(0);
}
if (process.argv[1] === fileURLToPath(import.meta.url) && !process.env.NODE_TEST_CONTEXT) await crowd();
