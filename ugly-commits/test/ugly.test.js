import test from 'node:test';
import assert from 'node:assert/strict';
import { tally, first, year, pack, unpack, sample, today, MONTHS } from '../js/data.js';
import { question, answer } from '../js/github.js';
import { knit, inside, COLS, ROWS } from '../js/chart.js';

test('days are added up, and nonsense is left out', () => {
  assert.deepEqual([...tally([['2026-01-05', 1], ['2026-01-05', 1], ['2026-02-01', 12]])], [['2026-01-05', 2], ['2026-02-01', 12]]);
  assert.deepEqual([...tally([['2026-13-45', 1], ['2026-1-5', 1], ['', 1], [undefined, 1], ['2026-01-05', 0], ['2026-01-05', NaN], ['2026-01-06T10:00', 1], ['2026-01-07', 20000]])], [['2026-01-07', 9999]]);
});

test('GitHub is asked for the whole sweater, in halves that overlap', () => {
  for (const end of ['2026-12-22', '2026-12-26', '2026-12-27', '2024-02-29']) {
    const [a, b, c, d] = question(end).match(/\d{4}-\d\d-\d\d/g), days = (x, y) => (Date.parse(y) - Date.parse(x)) / 864e5; assert.deepEqual([a, d], [first(end), end]);
    assert.ok(days(a, b) < 365 && days(c, d) < 365, 'GitHub refuses more than a year'); assert.ok(days(c, b) >= 1, 'a day at the seam would be cut in two');
  }
  const half = (shared, ...l) => ({ hasAnyRestrictedContributions: shared, contributionCalendar: { weeks: l.map(w => ({ contributionDays: w.map(([date, contributionCount]) => ({ date, contributionCount })) })) } });
  const r = answer({ data: { viewer: { login: 'ed', a: half(false, [['2026-06-20', 4], ['2026-06-21', 1]]), b: half(true, [['2026-06-21', 5], ['2026-06-22', 0]], [['2026-06-28', 2]]) } } });
  assert.deepEqual([r.who, r.shared, [...r.counts]], ['ed', true, [['2026-06-20', 4], ['2026-06-21', 5], ['2026-06-28', 2]]]);
  for (const bad of [null, {}, { data: null, errors: [{}] }, { data: { viewer: null } }]) assert.throws(() => answer(bad));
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
    assert.match(run('--everyone').stdout, /^8 commits/); assert.equal(run('--author', 'nobody@example.com').status, 2); assert.match(run('--author', 'nobody@example.com').stderr, /no commits by nobody@example.com/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the terminal version takes what it can get, without a question', async () => {
  const { mkdtempSync, rmSync, mkdirSync, writeFileSync, symlinkSync } = await import('node:fs'), { tmpdir } = await import('node:os'), path = await import('node:path'), { execFileSync, spawn } = await import('node:child_process'), { fileURLToPath } = await import('node:url');
  const top = mkdtempSync(path.join(tmpdir(), 'ugly-')), dir = n => { const d = path.join(top, n); mkdirSync(d, { recursive: true }); return d; }, tools = dir('tools'), gh = dir('gh'), out = dir('signed-out'), day = today(), env = p => ({ PATH: p.join(path.delimiter), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' });
  symlinkSync(execFileSync('which', ['git'], { encoding: 'utf8' }).trim(), path.join(tools, 'git')); for (const t of ['sh', 'cat']) symlinkSync(execFileSync('which', [t], { encoding: 'utf8' }).trim(), path.join(tools, t));
  const half = { hasAnyRestrictedContributions: false, contributionCalendar: { weeks: [{ contributionDays: [{ date: day, contributionCount: 41 }] }] } }, reply = scopes => writeFileSync(path.join(gh, 'reply'), `HTTP/2.0 200 OK\r\nContent-Type: application/json\r\n${scopes}\r\n\r\n${JSON.stringify({ data: { viewer: { login: 'ed-the-knitter', a: half, b: half } } })}`);
  writeFileSync(path.join(gh, 'gh'), `#!/bin/sh\n[ "$1 $2 $3 $4" = "api --include graphql -f" ] && cat "${gh}/reply"\n`, { mode: 0o755 }); writeFileSync(path.join(out, 'gh'), '#!/bin/sh\nexit 4\n', { mode: 0o755 });
  const empty = dir('empty'), code = dir('code/app'), git = (...a) => execFileSync('git', a, { cwd: code, env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 'me@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 'me@example.com', GIT_AUTHOR_DATE: day + 'T12:00:00', GIT_COMMITTER_DATE: day + 'T12:00:00' }, stdio: 'ignore' });
  git('init', '-q'); git('config', 'user.email', 'me@example.com'); for (let i = 0; i < 3; i++) git('-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'x' + i);
  // runs until it has printed an address, and gives back what it said and the page it would open
  const run = (cwd, p, ...a) => new Promise((ok, no) => { const c = spawn(process.execPath, [fileURLToPath(new URL('../bin/ugly-commits.js', import.meta.url)), ...a], { cwd, env: env(p) }); let s = ''; const t = setTimeout(() => c.kill(), 20000); c.stdout.on('data', d => { s += d; if (/ctrl-c/.test(s)) c.kill(); }); c.stderr.on('data', d => { s += d; }); c.on('error', no); c.on('close', code => { clearTimeout(t); ok({ said: s, first: s.split('\n')[0], code, to: s.match(/http:\/\/127\.0\.0\.1:\d+(\S*)/)?.[1] }); }); });
  try {
    reply('X-Oauth-Scopes: gist, read:org, repo'); let r = await run(code, [gh, tools]); assert.equal(r.first, '41 commits from your GitHub account, ed-the-knitter. Private work may be missing: give me your projects folder to count that too'); assert.match(r.to, /^\/\?mine#u10/); const y = unpack(r.to.split('#')[1]).year; assert.deepEqual([y.total, y.who, y.end], [41, 'ed-the-knitter', day]);
    reply('X-Oauth-Scopes: gist, read:user, repo'); r = await run(code, [gh, tools]); assert.equal(r.first, '41 commits from your GitHub account, ed-the-knitter');
    r = await run(empty, [gh, tools], path.join(top, 'code')); assert.equal(r.first, '3 commits in 1 repository', 'a folder means these repositories');
    for (const p of [[out, tools], [tools]]) { r = await run(path.join(top, 'code'), p); assert.equal(r.first, '3 commits in 1 repository'); r = await run(empty, p); assert.match(r.first, /^No git repositories in .*empty\. Choose your projects folder on the page instead\.$/); assert.equal(r.to, '/?folder'); }
    r = await run(empty, [gh]); assert.match(r.first, /^Git isn’t installed\./); assert.equal(r.to, '/?folder');
    r = await run(empty, [out, tools], '--print'); assert.equal(r.code, 2);
  } finally { rmSync(top, { recursive: true, force: true }); }
});
