import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { compile } from '../js/lang.js';
import { Machine, SIZE } from '../js/machine.js';
import { pack, unpack, toText, fromText, segments } from '../js/card.js';
import { qr, capacity } from '../js/qr.js';
import { GAMES } from '../js/games.js';

const jsQR = (() => { const m = { exports: {} }; new Function('module', 'exports', readFileSync(new URL('../vendor/jsQR.js', import.meta.url), 'utf8'))(m, m.exports); return m.exports.default || m.exports; })();
const picture = (code, k = 4, quiet = 4) => { const n = (code.size + quiet * 2) * k, d = new Uint8ClampedArray(n * n * 4).fill(255); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const cx = Math.floor(x / k) - quiet, cy = Math.floor(y / k) - quiet; if (cx >= 0 && cy >= 0 && cx < code.size && cy < code.size && code.get(cx, cy)) d.fill(0, (y * n + x) * 4, (y * n + x) * 4 + 3); } return [d, n, n]; };
const run = (src, frames = 1, keys = 0) => { const m = new Machine(compile(src).bytes); for (let i = 0; i < frames; i++) m.frame(keys); return m; };
const value = e => run(`frame { score = ${e} }`).score;

test('arithmetic', () => {
  assert.equal(value('1 + 2 * 3 - 4 / 2'), 5);
  assert.equal(value('(1 + 2) * -3'), -9);
  assert.equal(value('-7 % 5'), 3);
  assert.equal(value('300 * 100'), 30000);
  assert.equal(value('0.5 + 0.25'), 0.75);
  assert.equal(value('1 / 0'), 0);
  assert.equal(value('min(3, 8) + max(3, 8) + abs(-2) + flr(2.9) + sgn(-4)'), 14);
  assert.equal(value('1 < 2 and not (3 < 2) or 0'), 1);
  assert.ok(Math.abs(value('sin(90) + cos(180)')) < 1e-9);
});

test('fractions of any size keep their value', () => {
  for (const v of [0.0009, 0.0004, 0.0012, 0.001, 0.012, 0.014, 0.045, 1.4, 1 / 3, 2.25, 99.9, 150.5, 1000.25, 20000.5]) for (const s of [1, -1]) { const got = value(String(s * v)); assert.ok(Math.abs(got - s * v) <= v * 0.0021, `${s * v} became ${got}`); }
  assert.equal(value('0.5'), 0.5); assert.equal(value('0.001'), 0.001); assert.equal(value('0.0009'), 0.0009); assert.throws(() => compile('frame { score = 0.00001 }'), /too small/); assert.equal(value('0.1 * 10'), 1);
});

test('loops, lists and functions', () => {
  assert.equal(run('list a[10] var t = 0 frame { for k = 0 to 9 { a[k] = k * k } for k = 9 to 0 step -1 { t += a[k] } score = t }').score, 285);
  assert.equal(run('def fib(n) { if n < 2 { return n } return fib(n - 1) + fib(n - 2) } frame { score = fib(12) }').score, 144);
  assert.equal(run('var n = 0 frame { while n < 50 { n += 7 } score = n }').score, 56);
  assert.equal(run('def up2(q) { q += 1 q *= 2 return q } var x = 5 frame { score = up2(x) * 100 + x }').score, 1205);
  assert.equal(run('list a[4] frame { a[99] = 5 a[-1] = 5 score = a[99] + a[-1] + 1 }').score, 1);
});

test('long jumps work', () => {
  const body = 'x += 1 '.repeat(200);
  assert.equal(run(`var x frame { if 1 == 2 { ${body} } else { ${body} } for k = 1 to 3 { ${body} } score = x }`).score, 800);
});

test('mistakes are explained in plain words, with the line', () => {
  const says = (src, re) => assert.throws(() => compile(src), re);
  says('frame { y = 1 }', /Line 1: I don't know “y”.*var y/);
  says('var x\nframe {\n  x = \n}', /Line 4: expected a value/);
  says('frame { cls red', /never closed/);
  says('sprite s "XX" frame { }', /eight rows of eight/);
  says('def f(a) { return a } frame { f(1, 2) }', /takes 1 value, not 2/);
  says('var red = 1 frame { }', /already means something/);
  says('var x = 1', /needs a “frame/);
  says('frame { rect 1, 2, 3 }', /takes 5 values/);
  says('frame { } def', /needs a name/);
  says('def frame { }', /already used|needs a name|expected/);
  assert.equal(run('frame { text("HI", 3, 3, white) score = 7 }').score, 7);
  says('frame { ♥ }', /don't understand/);
});

test('drawing uses up time as well', () => {
  const words = 'W'.repeat(120);
  for (const src of [`frame { for k = 0 to 9999 { text "${words}", 0, 0, white } }`, 'frame { while 1 { cls red } }', 'frame { while 1 { circ 64, 64, 200, red } }', 'frame { while 1 { rect 0, 0, 128, 128, red } }', 'frame { while 1 { line -999, -999, 999, 999, red } }',
    // numbers that aren't numbers mustn't switch the budget off
    ...['circ 0, 0, a - a, 1', 'rect a - a, 0, 5, 5, 1', 'line a - a, 0, 5, 5, 1', 'spr 0, a - a, 0, 1', 'num a - a, 0, 0, 1', 'cls a - a', 'beep a - a, 2', 'shake a - a', 'dot a - a, 0, 1'].map(c => `var a = 200 frame { while 1 { a = a * a ${c} } }`)]) {
    const m = new Machine(compile(src).bytes), t = performance.now(); m.frame(0);
    assert.match(m.halted, /stuck/); assert.ok(performance.now() - t < 120, `${src.slice(0, 40)} took ${performance.now() - t} ms`);
  }
});

test('a card cannot hang or crash the console', () => {
  assert.match(run('frame { while 1 { } }').halted, /stuck in a loop/);
  assert.match(run('def f() { f() } frame { f() }').halted, /round in circles/);
  let seed = 3; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  const real = compile(GAMES[0].source).bytes;
  for (let i = 0; i < 400; i++) {
    const b = i % 2 ? Uint8Array.from({ length: 20 + rnd(300) }, () => rnd(256)) : Uint8Array.from(real, v => (rnd(40) ? v : rnd(256)));
    let m; try { m = new Machine(b); } catch (e) { assert.ok(e instanceof Error); continue; }
    for (let f = 0; f < 5; f++) m.frame(rnd(32));
    assert.ok(m.screen.every(v => v < 16));
  }
});

test('bytes survive becoming text', () => {
  for (let n = 0; n < 40; n++) { const b = Uint8Array.from({ length: n }, (_, i) => (i * 97 + n * 31) & 255); assert.deepEqual(fromText(toText(b)), b); }
  assert.deepEqual(fromText(toText(Uint8Array.of(255, 255, 255))), Uint8Array.of(255, 255, 255));
});

test('damaged cards are refused', async () => {
  const t = await pack(compile(GAMES[0].source).bytes);
  await assert.rejects(unpack(t.slice(0, 60) + (t[60] === 'A' ? 'B' : 'A') + t.slice(61)), /damaged|not a game/);
  await assert.rejects(unpack(t.slice(0, -9)), /damaged|short/);
  await assert.rejects(unpack('https://example.com'), /not a game card/);
});

test('every game compiles, prints, scans back and plays', async () => {
  for (const g of GAMES) {
    const { bytes, title } = compile(g.source), text = await pack(bytes);
    for (const site of ['', 'https://example.com/paper-arcade/']) {
      const code = qr(segments(text, site), { prefer: 18 });
      assert.ok(code.version <= 22, `${title} needs version ${code.version}`);
      const read = jsQR(...picture(code));
      assert.ok(read, `${title} does not scan`);
      assert.deepEqual(await unpack(read.data), bytes);
    }
    for (const seed of [1, 2, 3]) {
      const m = new Machine(bytes, seed); let n = 0;
      for (; n < 1500 && !m.over; n++) { m.frame([16, 18, 17, 2, 1, 8, 4, 0][Math.floor(n / 11 + seed) % 8]); assert.equal(m.halted, null, `${title}: ${m.halted}`); }
      assert.ok(n > 30, `${title} ends too soon`);
    }
  }
});

test('QR codes of every size and level read back', () => {
  let s = 'PAPER ARCADE 0123456789 $%*+-./:'; while (s.length < 1500) s += s;
  for (const level of ['L', 'M', 'Q']) for (const n of [1, 20, 90, 250, 600, 1200]) { const c = qr(s.slice(0, n), { levels: [level] }), r = jsQR(...picture(c, 3)); assert.equal(r?.data, s.slice(0, n), `${level} ${n} (version ${c.version})`); }
  assert.equal(jsQR(...picture(qr('hello, wörld ✂')))?.data, 'hello, wörld ✂');
});

test('every version a card can use reads back', () => {
  const s = Array.from({ length: 1900 }, (_, i) => 'PAPER0123456789ARCADE*+-./:'[(i * i + 7 * i) % 27]).join('');
  for (let v = 1; v <= 30; v++) { const n = Math.floor(((capacity(v, 'M') * 8 - 20) / 5.5)) - 1, c = qr(s.slice(0, n), { levels: ['M'], min: v, max: v }), r = jsQR(...picture(c, 3)); assert.equal(c.version, v); assert.equal(r?.data, s.slice(0, n), `version ${v}`); }
});

test('the swarm shoots, and speeds up', () => {
  let shots = 0; const m = new Machine(compile(GAMES.find(g => g.id === 'swarm').source).bytes, 5);
  for (let i = 0; i < 1500 && !m.over; i++) { const was = m.lists[4].slice(); m.frame(0); m.lists[4].forEach((y, k) => { if (y < was[k] && y < 120) shots++; }); }
  assert.ok(shots > 5, `${shots} shots`);
});

test('the landing ground has no seam at the edge', () => {
  for (let seed = 1; seed < 40; seed++) { const m = new Machine(compile(GAMES.find(g => g.id === 'soft-landing').source).bytes, seed); m.vars[0] = 120; m.vars[1] = 30; m.vars[2] = 1; m.vars[3] = -0.2; for (let i = 0; i < 20; i++) m.frame(0); assert.ok(!m.over, `crashed in open sky, seed ${seed}`); assert.ok(m.vars[0] < 60, 'did not cross'); }
});

test('drawing off the screen is safe', () => {
  const m = run('sprite s "XXXXXXXX XXXXXXXX XXXXXXXX XXXXXXXX XXXXXXXX XXXXXXXX XXXXXXXX XXXXXXXX" frame { rect -50, -50, 999, 999, red  circ 200, 200, 90, blue  line -999, 5, 999, 9, lime  spr s, 125, -3, white  text "OFF", 126, 126, white  dot 500, 500, red }');
  assert.equal(m.screen.length, SIZE * SIZE); assert.equal(m.halted, null);
});

test('the offline copy is complete', () => {
  const at = f => new URL('../' + f, import.meta.url), list = readFileSync(at('sw.js'), 'utf8').match(/FILES = \[(.*?)\]/s)[1].match(/'([^']+)'/g).map(s => s.slice(1, -1));
  for (const f of list) assert.ok(existsSync(at(f)), f + ' is listed but missing');
  for (const f of readdirSync(at('js'))) assert.ok(list.includes('js/' + f), f + ' would be missing offline');
});
