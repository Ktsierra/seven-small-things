import test from 'node:test';
import assert from 'node:assert/strict';
import { GLYPHS, glyph, words, rows, slug, area, inside } from '../js/letters.js';
import { layout, R, FLOOR, TRACK } from '../js/layout.js';
import { Snow } from '../js/snow.js';
import { melody } from '../js/tune.js';

test('every letter and digit has a building', () => {
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') assert.ok(GLYPHS[c], c);
});

test('buildings are sound: closed, right way round, about six units tall', () => {
  for (const c of Object.keys(GLYPHS)) {
    const g = glyph(c);
    assert.ok(area(g.outline) > 4, c + ' has walls');
    assert.ok(g.height >= 5.9 && g.height <= 6.6, c + ' height ' + g.height);
    assert.ok(Math.min(...g.outline.map(p => p[0])) >= -0.01, c + ' starts at x=0');
    for (const h of g.holes) for (const [x, y] of h) assert.ok(inside(x, y, g.outline), c + ' has a hole outside its walls');
    for (const [x, y] of g.windows) assert.ok(inside(x, y, g.outline), c + ' window is in a wall');
    assert.ok(g.drifts.length, c + ' has somewhere for snow to land');
    assert.ok(g.windows.length + g.holes.length > 0, c + ' has a light on');
  }
});

test('names become words', () => {
  assert.deepEqual(words('José-María'), ['JOSE', 'MARIA']);
  assert.deepEqual(words("  o'neil "), ['O', 'NEIL']);
  assert.deepEqual(words('Łukasz Øst'), ['LUKASZ', 'OST']);
  assert.deepEqual(words('🎄'), []);
  assert.equal(slug('Merry Christmas Ana'), 'merry-christmas-ana');
  assert.match(slug('Zoë & Ünal!'), /^[a-z0-9-]*$/);
});

test('no letter is left behind', () => {
  assert.deepEqual(rows('Merry Christmas Mum and Dad'), ['MERRY', 'CHRISTMAS', 'MUM', 'AND DAD']);
  assert.equal(slug('Merry Christmas Mum and Dad'), 'merry-christmas-mum-and-dad');
  assert.deepEqual(words('Đức Sœur Þóra Işıl'), ['DUC', 'SOEUR', 'THORA', 'ISIL']);
  assert.deepEqual(words('Наталья Щербакова'), ['NATALYA', 'SHCHERBAKOVA']);
  assert.deepEqual(words('Ελένη Γιώργος'), ['ELENI', 'GIORGOS']);
  assert.deepEqual(words('さくら'), []); assert.deepEqual(words('Ａｎａ ２'), ['ANA', '2']);
  for (const t of ['a b c d e f g h i j', 'Bartholomewsson-Featherstonehaugh', 'Happy birthday to you dear Grandma', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW']) {
    const r = rows(t); assert.ok(r.length <= 4); assert.equal(r.join('').replaceAll(' ', ''), words(t).join(''));
    const l = layout(t); assert.equal(l.population, words(t).join('').length);
  }
});

test('every town fits under the glass', () => {
  const names = ['A', 'Ana', 'Bo', 'WWWWWWWWWWWW', 'Maximilian', 'Merry Christmas', 'Merry Christmas Ana', 'I love you Mum', 'MMMMMMMMMMMM WWWWWWWWWWWW', 'x y z q', '2027', 'IIII', 'Merry Christmas Mum and Dad', 'Happy birthday to you dear Grandma', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW', 'a b c d e f g h i j k l'];
  for (const name of names) {
    const l = layout(name);
    assert.equal(l.letters.length, l.population);
    for (const b of l.letters) {
      const w = (glyph(b.ch).width * b.s) / 2, top = b.y + 6.4 * b.s * b.tall;
      assert.ok(Math.hypot(Math.abs(b.x) + w, top, b.z) < R, `${name}: ${b.ch} pokes through the glass (${Math.hypot(Math.abs(b.x) + w, top, b.z).toFixed(1)})`);
      assert.ok(b.s > 0.121, `${name} is too small to read`);
      assert.ok(b.y >= FLOOR - 0.1);
    }
    for (const t of l.trees) assert.ok(Math.abs(Math.hypot(t.x, t.z) - TRACK) > 0.7, name + ': tree on the line');
  }
});

test('the same name is always the same town', () => {
  const a = layout('Oliver'), b = layout('oliver');
  delete a.rnd; delete b.rnd;
  assert.deepEqual(a, b);
});

test('greetings read from top to bottom', () => {
  const l = layout('Merry Christmas Mum').letters, y = c => l.find(b => b.ch === c).y;
  assert.ok(y('E') > y('H') && y('H') > y('U'));
});

test('every name has its own tune, always the same', () => {
  assert.deepEqual(melody('Ana'), melody('ANA'));
  assert.notDeepEqual(melody('Ana'), melody('Bea'));
  for (const n of ['Ana', 'Zzzz', 'Merry Christmas', '2027']) for (const k of melody(n)) assert.ok(k.n >= 57 && k.n <= 92, `${n}: ${k.n}`);
  assert.equal(melody('').length, 0);
});

test('a blizzard stays inside the glass and spreads out', () => {
  const s = new Snow(3000, () => FLOOR);
  const oct = new Array(8).fill(0);
  for (let i = 0; i < 240; i++) { s.stir = 1.2; s.step(1 / 60); }
  for (let i = 0; i < s.n; i++) {
    const [x, y, z] = [0, 1, 2].map(k => s.pos[i * 3 + k]);
    assert.ok(Math.hypot(x, y, z) < R, 'escaped');
    if (y > FLOOR + 0.5) oct[(x > 0) + 2 * (z > 0) + 4 * (y > 2)]++;
  }
  const air = oct.reduce((a, b) => a + b);
  assert.ok(air > s.n * 0.5, `only ${air} in the air`);
  assert.ok(Math.max(...oct) < air * 0.6, 'bunched up: ' + oct);
});
