import test from 'node:test';
import assert from 'node:assert/strict';
import { read, year, pack, unpack, sample, MONTHS } from '../js/data.js';
import { knit, inside, COLS, ROWS } from '../js/chart.js';

test('dates are found in whatever people paste', () => {
  assert.deepEqual([...read('2026-01-05\n2026-01-05\n2026-02-01\n')], [['2026-01-05', 2], ['2026-02-01', 1]]);
  assert.deepEqual([...read('   3 2026-01-05\n  12 2026-02-01')], [['2026-01-05', 3], ['2026-02-01', 12]]);
  assert.deepEqual([...read('commit abc\nDate:   2026-03-04 10:00:00 +0100\n\n    Bump to 2026-01-01')], [['2026-03-04', 1]]);
  assert.deepEqual([...read('{"contributions":[{"date":"2026-01-05","count":4,"level":2},{"date":"2026-01-06","count":0}]}')], [['2026-01-05', 4]]);
  assert.deepEqual([...read('2026-12-20T10:00:00+01:00\r\n2026-12-20 23:10:00 -0500\r\n')], [['2026-12-20', 2]]);
  assert.equal(read('nothing to see').size, 0); assert.equal(read('2026-12-201').size, 0);
  assert.equal(read('2026-13-45').size, 0);
});

test('a year is 53 weeks that end today', () => {
  for (const end of ['2026-12-22', '2026-12-26', '2026-12-27', '2024-02-29']) {
    const y = year(new Map([[end, 3]]), end), n = y.days.length;
    assert.equal(y.days[n - 1].date, end); assert.equal(new Date(y.days[0].date).getUTCDay(), 0);
    assert.ok(n > 364 && n <= 371); assert.equal(y.total, 3); assert.equal(y.days[n - 1].level, 4);
    assert.equal(new Set(y.days.map(d => d.date)).size, n);
  }
});

test('the sums are right', () => {
  const y = year(new Map([['2026-03-02', 5], ['2026-03-03', 1], ['2026-03-04', 9], ['2026-08-08', 2]]), '2026-12-22');
  assert.equal(y.total, 17); assert.deepEqual([y.streak.n, y.streak.from, y.streak.to], [3, '2026-03-02', '2026-03-04']);
  assert.equal(y.best.date, '2026-03-04'); assert.equal(MONTHS[y.topMonth], 'March'); assert.equal(y.active, 4);
  assert.equal(y.topWeekday, 3); assert.ok(Math.abs(y.weekend - 2 / 17) < 1e-9);
  assert.equal(y.months.reduce((a, b) => a + b), 17); assert.equal(y.weekdays.reduce((a, b) => a + b), 17);
});

test('a link holds the whole year', () => {
  const y = sample('2026-12-22'); y.who = 'jane-doe-of-somewhere-long'; const s = pack(y, 3), u = unpack('#' + s);
  assert.deepEqual(u.year, y); assert.equal(u.yarn, 3); assert.ok(s.length < 420, s.length + ' characters'); assert.match(s, /^[\w.-]+$/);
  const big = year(new Map([['2026-05-05', 3000], ['2026-05-06', 61], ['2026-05-07', 62]]), '2026-12-22'); assert.deepEqual(unpack(pack(big)).year, big);
  for (const bad of ['', 'u1', 'u10zzzz', 'u10zzzzzzzzz-1-', 'u10gd4-!!-', 'u10gd4-' + '1'.repeat(400) + '-']) assert.equal(unpack(bad), null, bad);
});

test('every motif is a real number', () => {
  const y = sample('2026-12-22'), p = knit(y), b = p.body;
  // the squares
  for (let i = 0; i < y.days.length; i++) assert.equal(b.get(1 + Math.floor(i / 7) * 2, p.marks.year + 2 + (6 - (i % 7)) * 2), 5 + y.days[i].level, y.days[i].date);
  // taller trees for busier months, in the order they happened
  const height = m => { const at = (m - 12 + 12) % 12, x = at * 9 + 4; let h = 0; for (let j = 3; j < 26; j++) if ([7, 8].includes(b.get(x, p.marks.trees + j)) || b.get(x, p.marks.trees + j) === 1) h++; return h; };
  assert.ok(height(y.topMonth) > height(y.lowMonth));
  // one red nose
  const noses = y.weekdays.map((_, w) => b.get(w * 15 + 3 + (w > 3 ? 1 : 0) + 9, p.marks.deer + 2 + 7)); assert.equal(noses.filter(c => c === 0).length, 1); assert.equal(noses.indexOf(0), y.topWeekday);
  // stripes on the sleeve
  const n = y.streak.n; assert.ok(n > 0); let stripes = 0; for (let r = 12; r < p.left.rows; r++) if (p.left.get(3, r) && !p.left.get(3, r - 1)) stripes++; assert.equal(stripes, n);
});

test('long streaks and quiet years are told as they are', () => {
  const run = n => { const y = year(new Map(sample('2026-12-22').days.slice(-n).map(d => [d.date, 1])), '2026-12-22'), p = knit(y); return [p.marks.stripes, p.marks.each, p.right.notes[0]]; };
  assert.deepEqual(run(47).slice(0, 2), [47, 1]); assert.deepEqual(run(60).slice(0, 2), [30, 2]); assert.match(run(60)[2], /60 days, a stripe for every 2/);
  const flakes = n => { const p = knit(year(new Map(sample('2026-12-22').days.slice(-n).map(d => [d.date, 1])), '2026-12-22')); return [0, 1, 2, 6, 7, 8].filter(k => p.body.get(k * 12 + 5, p.marks.flakes + 5) === 1).length; };
  assert.deepEqual([flakes(1), flakes(45), flakes(180), flakes(371)], [1, 1, 3, 6]);
  assert.equal(year(new Map(), '2027-01-02').name, '2026'); assert.equal(year(new Map(), '2026-12-22').name, '2026'); assert.equal(year(new Map(), '2026-05-01').name, '2025');
});

test('it fits everybody', () => {
  const none = year(new Map(), '2026-12-22'), all = year(new Map(sample('2026-12-22').days.map(d => [d.date, 40])), '2026-12-22'), one = year(new Map([['2026-12-22', 1]]), '2026-12-22'), mad = year(new Map(sample('2026-12-22').days.map(d => [d.date, 9999])), '2026-12-22');
  for (const y of [none, all, one, mad]) { const p = knit(y); assert.ok(p.marks.top < ROWS - 4, 'too tall: ' + p.marks.top); for (const q of [p.body, p.left, p.right]) assert.ok(q.c.every(c => c < 10)); }
  assert.ok(inside(5, 5) && inside(COLS - 1, 100) && !inside(COLS / 2, ROWS - 2) && !inside(0, ROWS - 1));
});

test('the terminal version counts each commit once', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path'), { execFileSync, spawnSync } = await import('node:child_process'), { fileURLToPath } = await import('node:url');
  const dir = mkdtempSync(join(tmpdir(), 'ugly-')), day = k => new Date(Date.now() - k * 864e5).toISOString().slice(0, 10) + 'T12:00:00', sh = (cwd, args, date) => execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd, env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_COMMITTER_NAME: 'T', GIT_AUTHOR_EMAIL: args.who || 'me@example.com', GIT_COMMITTER_EMAIL: 'me@example.com', ...(date && { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }) }, stdio: 'ignore' });
  try {
    sh(dir, ['init', '-q', 'a']); execFileSync('git', ['config', 'user.email', 'me@example.com'], { cwd: join(dir, 'a') }); for (const k of [1, 1, 2, 3, 9, 500]) sh(join(dir, 'a'), ['commit', '-q', '--allow-empty', '-m', 'x' + k], day(k));
    sh(join(dir, 'a'), Object.assign(['commit', '-q', '--allow-empty', '-m', 'not mine'], { who: 'you@example.com' }), day(4)); sh(dir, ['clone', '-q', 'a', 'b']);
    // a repository of my own inside a repository, with my work email. Somebody whose email ends like mine. A stash
    sh(join(dir, 'a'), ['init', '-q', 'work']); execFileSync('git', ['config', 'user.email', 'me@work.example'], { cwd: join(dir, 'a', 'work') });
    for (const [k, who] of [[20, 'me@work.example'], [21, 'notme@work.example']]) sh(join(dir, 'a', 'work'), Object.assign(['commit', '-q', '--allow-empty', '-m', 'w' + k], { who }), day(k));
    const { writeFileSync } = await import('node:fs'); writeFileSync(join(dir, 'a', 'work', 'f'), 'x'); sh(join(dir, 'a', 'work'), Object.assign(['add', 'f'], {})); sh(join(dir, 'a', 'work'), Object.assign(['stash', '-q'], { who: 'me@work.example' }), day(1));
    const run = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/ugly-commits.js', import.meta.url)), dir, '--print', ...a], { encoding: 'utf8' });
    const auto = run(); assert.match(auto.stdout, /^6 commits in 3 repositories/, auto.stdout.slice(0, 60) + auto.stderr);
    const mine = run('--author', 'me@example.com'); assert.match(mine.stdout, /^5 commits in 3 repositories/, mine.stderr); assert.match(mine.stdout, /Longest streak, 3 days/);
    assert.match(run('--everyone').stdout, /^8 commits/); assert.equal(run('--author', 'nobody@example.com').status, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
