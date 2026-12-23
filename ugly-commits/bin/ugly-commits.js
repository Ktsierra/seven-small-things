#!/usr/bin/env node
// Counts your year, prints the sweater, and opens it in wool. It asks the GitHub account you're signed in to,
// or reads the repositories in a folder.
import { execFileSync, spawn } from 'node:child_process';
import { readFile, readdir, realpath } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tally, year, pack, sample, today } from '../js/data.js';
import { question, answer } from '../js/github.js';
import { SKIP } from '../js/git.js';
import { knit, inside, COLS, ROWS } from '../js/chart.js';
import { care } from '../js/label.js';
import { YARNS } from '../js/wool.js';

const HELP = `ugly-commits: your year of commits, as an ugly Christmas sweater

usage: ugly-commits [folders...] [options]

  folders          repositories, or folders with repositories in them. Without any, it
                   uses the account you're signed in to in GitHub's gh tool, and
                   without that, the repositories in this folder
  --author <who>   whose commits, as git spells it (default: your git email; repeatable)
  --everyone       everybody's commits
  --yarn <name>    ${YARNS.map(y => y.name.toLowerCase()).join(', ')}
  --print          only print it here, don't open the page
  --sample         somebody's made-up year
  -h, --help`;

const args = process.argv.slice(2), folders = [], authors = []; let everyone = false, print = false, demo = false, yarn = 0;
const die = m => { console.error('ugly-commits: ' + m); process.exit(2); };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '-h' || a === '--help') { console.log(HELP); process.exit(0); }
  else if (a === '--author') authors.push(args[++i] ?? die('--author needs a name or an email'));
  else if (a === '--everyone') everyone = true; else if (a === '--print') print = true; else if (a === '--sample') demo = true;
  else if (a === '--yarn') { yarn = YARNS.findIndex(y => y.name.toLowerCase() === (args[++i] || '').toLowerCase()); if (yarn < 0) die('no such yarn. Try ' + YARNS.map(y => y.name.toLowerCase()).join(', ')); }
  else if (a.startsWith('-')) die(`I don't know ${a}. Try --help.`); else folders.push(a);
}
/** Runs git and returns what it printed, or null if it refused. */
const git = (cwd, ...a) => { try { return execFileSync('git', a, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };

// repositories can be inside other repositories, and behind links, which can go round in circles
const been = new Set();
async function repos(dir, deep = 0) {
  let real; try { real = await realpath(dir); } catch { return []; } if (been.has(real)) return []; been.add(real);
  const here = existsSync(path.join(real, '.git')) ? [real] : []; if (deep > 4) return here;
  let l = []; try { l = await readdir(real, { withFileTypes: true }); } catch { return here; }
  const down = l.filter(e => (e.isDirectory() || e.isSymbolicLink()) && !e.name.startsWith('.') && !SKIP.has(e.name)); return [...here, ...(await Promise.all(down.map(e => repos(path.join(real, e.name), deep + 1)))).flat()];
}

const say = (n, w, many = w + 's') => `${n.toLocaleString('en')} ${n === 1 ? w : many}`;
/** What GitHub knows about whoever is signed in to its own tool, or null if nobody is. */
function account() {
  let out; try { out = execFileSync('gh', ['api', '--include', 'graphql', '-f', 'query=' + question(today())], { encoding: 'utf8', timeout: 20000, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; }
  try {
    const cut = out.search(/\r?\n\r?\n/), me = answer(JSON.parse(out.slice(cut))), y = year(me.counts, today(), me.who); if (!y.total) return null;
    // GitHub only counts private work for a sign-in that may read the profile, and gh doesn't ask for that by itself
    const may = out.slice(0, cut).match(/^x-oauth-scopes:(.*)$/im)?.[1].split(',').map(x => x.trim()), all = me.shared || !may || may.includes('user') || may.includes('read:user');
    return { y, from: `${say(y.total, 'commit')} from your GitHub account, ${me.who}${all ? '' : '. Private work may be missing: give me your projects folder to count that too'}` };
  } catch { return null; }
}

/** What's in the repositories here, or { why } there's nothing. */
async function folder() {
  if (git('.', '--version') === null) return { why: 'git isn’t installed' };
  const start = (folders.length ? folders : ['.']).map(f => path.resolve(f)), found = (await Promise.all(start.map(async f => { const top = git(f, 'rev-parse', '--show-toplevel')?.trim(); return repos(top || f); }))).flat(); if (!found.length) return { why: `no git repositories in ${start.join(' or ')}` };
  // people use one email at work and another at home, so gather all of them. In angle brackets,
  // or ed@corp.com would also be fred@corp.com
  const mine = [...new Set([process.cwd(), ...found].map(r => git(r, 'config', 'user.email')?.trim()).filter(Boolean))].map(e => `<${e}>`), who = everyone ? [] : authors.length ? authors : mine; if (!who.length && !everyone) return { why: 'git doesn’t know your email' };
  // the same commit can be in several clones. Count it once. No --since: git stops looking at the
  // first old commit it meets, which loses things when the history isn't in order. And a stash isn't a commit
  const seen = new Map(), refused = []; for (const r of found) { const out = git(r, 'log', '--exclude=refs/stash', '--exclude=refs/notes/*', '--all', '--date=short', '--format=%H %ad', '--fixed-strings', '--regexp-ignore-case', ...who.map(w => '--author=' + w)); if (out === null) { refused.push(r); continue; } for (const line of out.split('\n')) { const [h, d] = line.split(' '); if (d) seen.set(h, d); } }
  for (const r of refused) console.error(`ugly-commits: git wouldn’t read ${r}, so it isn’t counted.`);
  const n = found.length - refused.length, y = year(tally([...seen.values()].map(d => [d, 1])), today()), where = say(n, 'repository', 'repositories'); return y.total ? { y, from: `${say(y.total, 'commit')} in ${where}` } : { why: `no commits by ${who.map(w => w.replace(/^<|>$/g, '')).join(' or ') || 'anybody'} in the last year in ${where}` };
}

function wool(y) {
  const p = knit(y).body, rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(';'), c = YARNS[yarn].c.map(rgb), at = (x, r) => (r >= 0 && r < ROWS && inside(x, r) ? c[p.get(x, r)] : null);
  if (process.stdout.isTTY && process.stdout.columns < COLS) return console.log(`(Make the terminal ${COLS} columns wide to see the sweater here.)`);
  for (let r = ROWS - 1; r >= 0; r -= 2) { let s = ''; for (let x = 0; x < COLS; x++) { const a = at(x, r), b = at(x, r - 1); s += a && b ? `\x1b[38;2;${a};48;2;${b}m▀` : a ? `\x1b[0;38;2;${a}m▀` : b ? `\x1b[0;38;2;${b}m▄` : '\x1b[0m '; } console.log(s + '\x1b[0m'); }
}

const plain = !folders.length && !authors.length && !everyone, { y, from, why } = demo ? { y: sample() } : (plain && account()) || await folder();
if (y) {
  if (from) console.log(from); if (process.stdout.isTTY || print) wool(y); console.log(); for (const [, t] of care(y)) console.log('  ' + t); console.log();
} else if (print || authors.length || everyone) die(why + '.');
else console.log(`${why[0].toUpperCase() + why.slice(1)}. Choose your projects folder on the page instead.`);

if (!print) {
  const root = fileURLToPath(new URL('..', import.meta.url)), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png' };
  const server = createServer(async (q, a) => { try { const f = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^([/\\])+/, '') || 'index.html'); if (!f.startsWith(root)) throw 0; const b = await readFile(f); a.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); a.end(b); } catch { a.writeHead(404); a.end(); } });
  server.listen(0, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/${y ? `${demo ? '' : '?mine'}#${pack(y, yarn)}` : '?folder'}`; console.log(`${y ? 'See it in wool' : 'The page'}: ${url}\n(ctrl-c to stop)`);
    const [cmd, ...a] = process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url]; spawn(cmd, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  });
}
