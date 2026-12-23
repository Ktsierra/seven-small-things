// Real repositories, made with git, read by js/git.js and compared with what git log says
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readdirSync, readFileSync, renameSync, openAsBlob, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { commits, fromHandle, fromEntry, fromFiles, together, people } from '../js/git.js';
import { inflate } from '../js/pack.js';
import { tally } from '../js/data.js';

const top = mkdtempSync(path.join(tmpdir(), 'ugly-git-')); after(() => rmSync(top, { recursive: true, force: true }));
const ME = 'me@example.com', END = '2026-12-22', FROM = '2025-12-21', at = (k, hour = 12, zone = '+0000') => `${new Date(Date.parse(END) - k * 864e5).toISOString().slice(0, 10)}T${String(hour).padStart(2, '0')}:00:00${zone}`;
const git = (cwd, args, { who = ME, date, by, input } = {}) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', '-c', 'protocol.file.allow=always', ...args], { cwd, input, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: who.split('@')[0], GIT_AUTHOR_EMAIL: who, GIT_COMMITTER_NAME: 'Me', GIT_COMMITTER_EMAIL: ME, ...(date && { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: by || date }) } });
const make = (name, ...how) => { const d = path.join(top, name); mkdirSync(path.dirname(d), { recursive: true }); git(top, ['init', '-q', ...how, d]); git(d, ['config', 'user.email', ME]); return d; };
const commit = (d, date, o = {}) => git(d, ['commit', '-q', '--allow-empty', '-m', o.m || 'work on ' + date], { date, ...o });

// a folder on disk, looking like each of the three things a browser gives us
const handle = p => statSync(p).isDirectory() ? { kind: 'directory', name: path.basename(p), async *values() { for (const n of readdirSync(p)) yield handle(path.join(p, n)); } } : { kind: 'file', name: path.basename(p), getFile: () => openAsBlob(p) };
const entry = p => statSync(p).isDirectory() ? { isDirectory: true, name: path.basename(p), createReader() { const l = readdirSync(p); return { readEntries: ok => ok(l.splice(0, 3).map(n => entry(path.join(p, n)))) }; } } : { isDirectory: false, name: path.basename(p), file: (ok, no) => openAsBlob(p).then(ok, no) };
const files = async p => { const out = [], base = path.dirname(p), down = async d => { for (const n of readdirSync(d)) { const q = path.join(d, n); if (statSync(q).isDirectory()) await down(q); else { const b = await openAsBlob(q); b.webkitRelativePath = path.relative(base, q).split(path.sep).join('/'); out.push(b); } } }; await down(p); return out; };
const read = (d, o) => commits(typeof d === 'string' ? fromHandle(handle(d)) : d, { from: FROM, to: END, ...o });
const days = r => Object.fromEntries([...tally(r.commits.filter(c => !r.who.length || r.who.includes(c.mail.toLowerCase())).map(c => [c.day, 1]))].sort());
/** What git itself says, for one or more repositories, each commit once. */
const truth = (dirs, who = [ME]) => {
  const seen = new Map(); for (const d of dirs) for (const l of git(d, ['log', '--exclude=refs/stash', '--exclude=refs/notes/*', '--all', '--date=short', '--format=%H %ad', '--fixed-strings', '--regexp-ignore-case', ...who.map(w => `--author=<${w}>`)]).split('\n')) { const [h, day] = l.split(' '); if (day >= FROM && day <= END) seen.set(h, day); }
  return Object.fromEntries([...tally([...seen.values()].map(d => [d, 1]))].sort());
};
const same = async (d, dirs, o = {}) => { const r = await read(d), want = truth(dirs, o.who); assert.deepEqual(days(r), want); assert.deepEqual([r.broken, r.elsewhere, r.shallow], [[], [], []]); if (o.n) assert.equal(Object.values(want).reduce((a, b) => a + b, 0), o.n); return r; };

test('zlib comes undone, whatever follows it', () => {
  const rnd = Uint8Array.from({ length: 70000 }, (_, i) => (i * i * 31 + (i >> 3)) & 255), long = Buffer.from('knit one, purl two. '.repeat(9000)), junk = Buffer.from('and then the next object');
  for (const b of [Buffer.alloc(0), Buffer.from('a'), long, rnd]) for (const o of [{ level: 0 }, { level: 1 }, { level: 9 }, { strategy: 4 }]) {
    const z = deflateSync(b, o), out = inflate(Buffer.concat([z, junk]), 0, b.length); assert.ok(Buffer.from(out).equals(Buffer.from(b))); assert.equal(out.end, z.length); assert.equal(inflate(z).length, b.length);
  }
  const z = deflateSync(long); for (const bad of [z.subarray(0, 40), Buffer.from('not zlib at all'), Buffer.concat([z.subarray(0, 9), junk])]) assert.throws(() => inflate(bad)); assert.throws(() => inflate(z, 0, 10));
});

test('loose objects, packs with changes on changes, branches, tags and merges', async () => {
  const d = make('mixed/app');
  for (let i = 0; i < 90; i++) { writeFileSync(path.join(d, 'f'), 'line\n'.repeat(i)); git(d, ['add', 'f']); commit(d, at(300 - i * 2, i % 24), { m: `Change ${i}\n\n${'The same long explanation, again and again. '.repeat(20)}${i}`, who: i % 7 ? ME : 'you@example.com' }); }
  git(d, ['branch', 'gone-from-main']); git(d, ['repack', '-adfq', '--depth=50', '--window=50']); git(d, ['pack-refs', '--all']);
  assert.match(git(d, ['verify-pack', '-v', ...readdirSync(path.join(d, '.git/objects/pack')).filter(f => f.endsWith('.idx')).map(f => path.join(d, '.git/objects/pack', f))]), /commit .* \d+ [0-9a-f]{40}\n/, 'some commits should be stored as changes');
  for (let b = 0; b < 40; b++) { git(d, ['checkout', '-q', '-b', `feature/${b}/x`, 'main']); commit(d, at(b)); if (b % 2) git(d, ['tag', '-a', `v${b}`, '-m', 'a tag'], { date: at(b) }); }
  git(d, ['checkout', '-q', 'main']); git(d, ['merge', '-q', '--no-ff', '-m', 'merge', 'feature/1/x', 'feature/2/x', 'feature/3/x'], { date: at(0) });
  await same(path.join(top, 'mixed'), [d]);
  git(d, ['gc', '-q']); await same(fromFiles(await files(d)), [d]); const r = await same(path.join(top, 'mixed'), [d]); assert.equal(r.repositories, 1); assert.deepEqual(r.who, [ME]);
});

test('packs whose changes name the object they change', async () => {
  const d = path.join(top, 'mixed/app'), to = make('named/app'), pack = execFileSync('git', ['pack-objects', '--all', '--stdout', '-q', '--no-reuse-delta', '--window=50'], { cwd: d, input: '', maxBuffer: 1 << 28 });
  execFileSync('git', ['index-pack', '--stdin'], { cwd: to, input: pack, stdio: ['pipe', 'ignore', 'pipe'] }); git(to, ['update-ref', 'refs/heads/main', git(d, ['rev-parse', 'main']).trim()]);
  await same(path.join(top, 'named'), [to]);
});

test('a branch that moved on leaves its old commits behind', async () => {
  const d = make('moved/app'); commit(d, at(9)); commit(d, at(8), { m: 'first try' }); git(d, ['pack-refs', '--all']); git(d, ['commit', '-q', '--amend', '--allow-empty', '-m', 'second try'], { date: at(7) });
  await same(path.join(top, 'moved'), [d], { n: 2 });
  writeFileSync(path.join(d, 'f'), 'x'); git(d, ['add', 'f']); git(d, ['stash', '-q'], { date: at(1) }); git(d, ['notes', 'add', '-m', 'a note'], { date: at(2) }); await same(path.join(top, 'moved'), [d], { n: 2 });
  git(d, ['checkout', '-q', '--detach']); commit(d, at(3)); await same(path.join(top, 'moved'), [d], { n: 3 });
});

test('dates out of order, and a day is a day where you were', async () => {
  const d = make('order/app'); commit(d, at(5)); for (let i = 0; i < 300; i++) commit(d, at(900 + i)); commit(d, at(4)); for (let i = 0; i < 50; i++) commit(d, at(4000 - i)); commit(d, at(200, 12), { by: at(1) }); commit(d, at(500), { by: at(2) }); commit(d, at(3), { by: at(700) });
  commit(d, at(30, 23, '-1100')); commit(d, at(40, 1, '+1345')); commit(d, at(50, 0, '+0530')); commit(d, at(366, 23, '-0800')); commit(d, at(367)); commit(d, at(-3)); commit(d, at(0, 23, '-1200'));
  const r = await same(path.join(top, 'order'), [d]); for (const k of [3, 4, 5, 30, 40, 50, 200]) assert.equal(days(r)[at(k).slice(0, 10)], 1, 'day ' + k);
});

test('clones, repositories inside repositories, worktrees and submodules', async () => {
  const home = path.join(top, 'code'), a = make('code/a'); for (const k of [1, 1, 2, 3, 9, 500]) commit(a, at(k)); commit(a, at(4), { who: 'you@example.com' });
  git(home, ['clone', '-q', 'a', 'b']); const b = path.join(home, 'b'); commit(b, at(6)); const work = make('code/a/work'); git(work, ['config', 'user.email', 'Me@Work.example']); commit(work, at(20), { who: 'me@work.example' }); commit(work, at(21), { who: 'notme@work.example' });
  const empty = make('code/empty'), tree = path.join(home, 'deep', 'er', 'tree'); git(a, ['worktree', 'add', '-q', '--detach', tree]); commit(tree, at(11));
  const sub = path.join(home, 'with-sub'); make('code/with-sub'); git(sub, ['submodule', '--quiet', 'add', a, 'parts/sub']); commit(sub, at(12)); commit(path.join(sub, 'parts/sub'), at(13));
  make('code/a/node_modules/theirs'); commit(path.join(home, 'a/node_modules/theirs'), at(14)); mkdirSync(path.join(home, 'nothing here'));
  assert.ok(statSync(path.join(tree, '.git')).isFile()); assert.ok(statSync(path.join(sub, 'parts/sub/.git')).isFile());
  const all = [a, b, work, tree, sub, path.join(sub, 'parts/sub')], who = [ME, 'me@work.example'];
  for (const f of [fromHandle(handle(home)), fromEntry(entry(home)), fromFiles(await files(home)), together(['a', 'b', 'deep', 'with-sub', 'empty'].map(x => fromEntry(entry(path.join(home, x)))))]) {
    const r = await same(f, all, { who, n: 10 }); assert.equal(r.repositories, 6); assert.deepEqual(r.who.sort(), who);
  }
  // only the worktree: the rest of it is somewhere else
  const lost = await read(path.join(home, 'deep')); assert.deepEqual([lost.repositories, lost.elsewhere], [0, ['tree']]);
  // the repository itself, or even its .git
  await same(a, [a, work], { who }); await same(path.join(a, '.git'), [a]); const none = await read(empty); assert.deepEqual([none.repositories, none.commits.length], [1, 0]);
});

test('somebody we don’t know picks their name', async () => {
  const d = make('fresh/app'); git(d, ['config', '--unset', 'user.email']); for (const [k, who] of [[1, 'ann@home.org'], [2, 'ann@home.org'], [3, 'bob@home.org'], [4, 'ann@work.org']]) commit(d, at(k), { who }); rmSync(path.join(d, '.git/logs'), { recursive: true });
  const r = await read(d); assert.deepEqual(r.who, []); assert.equal(r.commits.length, 4); assert.deepEqual(people(r.commits).map(p => [p.name, p.n, [...p.mails].sort()]), [['ann', 3, ['ann@home.org', 'ann@work.org']], ['bob', 1, ['bob@home.org']]]);
});

test('a machine’s name in the log isn’t you', async () => {
  const d = make('robot/app'); git(d, ['config', 'user.email', 'noreply@example.com']); commit(d, at(1), { who: 'noreply@example.com' }); commit(d, at(2)); const r = await read(d); assert.deepEqual(r.who, [ME]); assert.deepEqual(days(r), { [at(2).slice(0, 10)]: 1 });
});

test('no repositories, half a clone, and damage', async () => {
  mkdirSync(path.join(top, 'plain/a/b'), { recursive: true }); assert.equal((await read(path.join(top, 'plain'))).repositories, 0);
  const d = make('whole/app'); for (let k = 20; k; k--) commit(d, at(k)); git(top, ['clone', '-q', '--depth', '3', 'file://' + d, path.join(top, 'half/app')]); const half = await read(path.join(top, 'half')); assert.deepEqual([half.shallow, half.commits.length], [['app'], 3]);
  // the whole one beside the half one fills it in
  renameSync(path.join(top, 'half/app'), path.join(top, 'whole/half')); const r = await read(path.join(top, 'whole')); assert.equal(r.commits.length, 20);
  const bad = make('bad/app'); commit(bad, at(3)); commit(bad, at(2)); const h = git(bad, ['rev-parse', 'HEAD~1']).trim(); rmSync(path.join(bad, '.git/objects', h.slice(0, 2), h.slice(2))); const b = await read(path.join(top, 'bad')); assert.deepEqual([b.broken, b.commits.length, b.repositories], [['app'], 1, 1]);
  await assert.rejects(read(fromHandle({ kind: 'directory', name: 'x', async *values() { throw new DOMException('no', 'NotReadableError'); } })), { name: 'NotReadableError' });
  const stop = new AbortController(); stop.abort(); await assert.rejects(read(d, { stop: stop.signal }), { name: 'AbortError' });
});

const can = (...how) => { try { git(top, ['init', '-q', ...how, path.join(top, 'try' + how.join(''))]); return true; } catch { return false; } };
test('SHA-256 repositories', { skip: !can('--object-format=sha256') && 'this git can’t make them' }, async () => {
  const d = make('sha256/app', '--object-format=sha256'); for (let k = 60; k; k--) commit(d, at(k), { m: 'A long story about knitting, told again. '.repeat(9) + k }); git(d, ['repack', '-adfq']); commit(d, at(1)); await same(path.join(top, 'sha256'), [d], { n: 61 });
});
for (const hash of ['sha1', 'sha256']) test(`reftable, with ${hash}`, { skip: !can('--ref-format=reftable') && 'this git can’t make them' }, async () => {
  const d = make('reftable-' + hash + '/app', '--ref-format=reftable', '--object-format=' + hash); git(d, ['config', '--unset', 'user.email']); assert.ok(existsSync(path.join(d, '.git/reftable/tables.list')));
  const base = (commit(d, at(100)), git(d, ['rev-parse', 'HEAD']).trim()); for (let k = 30; k; k--) commit(d, at(k)); for (let i = 0; i < 700; i++) if (i % 100 === 0) commit(d, at(40 + i / 100)); git(d, ['update-ref', '--stdin'], { input: Array.from({ length: 1500 }, (_, i) => `create refs/heads/many/branch-${i} ${base}\n`).join('') });
  git(d, ['checkout', '-q', '-b', 'side']); commit(d, at(50)); git(d, ['tag', '-a', 'v1', '-m', 'one']); git(d, ['checkout', '-q', 'main']); git(d, ['branch', '-q', '-D', 'side']); git(d, ['checkout', '-q', '-b', 'dropped']); commit(d, at(60)); git(d, ['checkout', '-q', 'main']); git(d, ['branch', '-q', '-D', 'dropped']);
  const r = await same(path.join(top, 'reftable-' + hash), [d], { n: 39 }); assert.deepEqual(r.who, [ME]); git(d, ['pack-refs', '--all']); assert.deepEqual((await same(path.join(top, 'reftable-' + hash), [d], { n: 39 })).who, [ME]);
});

// a folder that something happens to while it's being read: when `list` or `getFile` gets to p, before or after
const watched = (p, at, before, after, dir = true) => ({
  kind: dir ? 'directory' : 'file', name: path.basename(p),
  async *values() { if (p === at) before(); const l = readdirSync(p, { withFileTypes: true }); if (p === at) after(); for (const x of l) yield watched(path.join(p, x.name), at, before, after, x.isDirectory()); },
  async getFile() { if (p === at) before(); const b = new Blob([readFileSync(p)]); if (p === at) after(); return b; },
});
test('git tidies up the branches while we’re reading', { skip: !can('--ref-format=reftable') && 'this git can’t make them' }, async () => {
  for (const when of ['before', 'after']) {
    const d = make(`tidy-${when}/app`, '--ref-format=reftable'), list = path.join(d, '.git/reftable/tables.list'); for (let k = 9; k; k--) commit(d, at(k)); const was = readFileSync(list, 'utf8'); let n = 0;
    const tidy = () => { if (!n++) { git(d, ['pack-refs', '--all']); assert.notEqual(readFileSync(list, 'utf8'), was); } }, nothing = () => {};
    const r = await read(fromHandle(watched(path.dirname(d), list, when === 'before' ? tidy : nothing, when === 'after' ? tidy : nothing))); assert.ok(n); assert.deepEqual([days(r), r.broken], [truth([d]), []], when);
  }
});
test('git packs the commits while we’re reading', async () => {
  for (const [name, where, packed] of [['loose', 'objects', false], ['packed', 'objects/pack', true]]) {
    const d = make(`packing-${name}/app`); for (let k = 9; k > 3; k--) commit(d, at(k)); if (packed) git(d, ['repack', '-adq']); for (let k = 3; k; k--) commit(d, at(k)); const p = path.join(d, '.git', where); let n = 0;
    const r = await read(fromHandle(watched(path.dirname(d), p, () => {}, () => { if (!n++) { const was = readdirSync(p); git(d, ['repack', '-adq']); assert.ok(was.some(x => !readdirSync(p).includes(x)), 'nothing moved'); } }))); assert.ok(n); assert.deepEqual([days(r), r.broken], [truth([d]), []], name);
  }
});
