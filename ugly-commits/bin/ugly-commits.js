#!/usr/bin/env node
// Finds your repositories, counts your commits, prints the sweater, and opens it in wool.
import { execFileSync, spawn } from 'node:child_process';
import { readFile, readdir, realpath } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { read, year, pack, sample, today } from '../js/data.js';
import { knit, inside, COLS, ROWS } from '../js/chart.js';
import { care } from '../js/label.js';
import { YARNS } from '../js/wool.js';

const HELP = `ugly-commits: your year of commits, as an ugly Christmas sweater

usage: ugly-commits [folders...] [options]

  folders          repositories, or folders with repositories in them (default: here)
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
const been = new Set(), SKIP = new Set(['node_modules', 'vendor', 'target', 'dist', 'build']);
async function repos(dir, deep = 0) {
  let real; try { real = await realpath(dir); } catch { return []; } if (been.has(real)) return []; been.add(real);
  const here = existsSync(path.join(real, '.git')) ? [real] : []; if (deep > 4) return here;
  let l = []; try { l = await readdir(real, { withFileTypes: true }); } catch { return here; }
  const down = l.filter(e => (e.isDirectory() || e.isSymbolicLink()) && !e.name.startsWith('.') && !SKIP.has(e.name)); return [...here, ...(await Promise.all(down.map(e => repos(path.join(real, e.name), deep + 1)))).flat()];
}

let where = '';
async function commits() {
  const start = (folders.length ? folders : ['.']).map(f => path.resolve(f)), found = (await Promise.all(start.map(async f => { const top = git(f, 'rev-parse', '--show-toplevel')?.trim(); return repos(top || f); }))).flat(); if (!found.length) die('no git repositories there.');
  // people use one email at work and another at home, so gather all of them. In angle brackets,
  // or ed@corp.com would also be fred@corp.com
  const mine = [...new Set([process.cwd(), ...found].map(r => git(r, 'config', 'user.email')?.trim()).filter(Boolean))].map(e => `<${e}>`), who = everyone ? [] : authors.length ? authors : mine; if (!who.length && !everyone) die('git doesn’t know your email. Use --author or --everyone.');
  // the same commit can be in several clones. Count it once. No --since: git stops looking at the
  // first old commit it meets, which loses things when the history isn't in order. And a stash isn't a commit
  const seen = new Map(), refused = []; for (const r of found) { const out = git(r, 'log', '--exclude=refs/stash', '--exclude=refs/notes/*', '--all', '--date=short', '--format=%H %ad', '--fixed-strings', '--regexp-ignore-case', ...who.map(w => '--author=' + w)); if (out === null) { refused.push(r); continue; } for (const line of out.split('\n')) { const [h, d] = line.split(' '); if (d) seen.set(h, d); } }
  for (const r of refused) console.error(`ugly-commits: git wouldn’t read ${r}, so it isn’t counted.`);
  const n = found.length - refused.length; where = `${n} ${n === 1 ? 'repository' : 'repositories'}`; return read([...seen.values()].join('\n'));
}

function wool(y) {
  const p = knit(y).body, rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(';'), c = YARNS[yarn].c.map(rgb), at = (x, r) => (r >= 0 && r < ROWS && inside(x, r) ? c[p.get(x, r)] : null);
  if (process.stdout.isTTY && process.stdout.columns < COLS) return console.log(`(Make the terminal ${COLS} columns wide to see the sweater here.)`);
  for (let r = ROWS - 1; r >= 0; r -= 2) { let s = ''; for (let x = 0; x < COLS; x++) { const a = at(x, r), b = at(x, r - 1); s += a && b ? `\x1b[38;2;${a};48;2;${b}m▀` : a ? `\x1b[0;38;2;${a}m▀` : b ? `\x1b[0;38;2;${b}m▄` : '\x1b[0m '; } console.log(s + '\x1b[0m'); }
}

const y = demo ? sample() : year(await commits(), today()); if (!y.total) die('no commits by you in the last year. Is --author right?');
if (where) console.log(`${y.total.toLocaleString('en')} commit${y.total === 1 ? '' : 's'} in ${where}`); if (process.stdout.isTTY || print) wool(y); console.log(); for (const [, t] of care(y)) console.log('  ' + t); console.log();

if (!print) {
  const root = fileURLToPath(new URL('..', import.meta.url)), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png' };
  const server = createServer(async (q, a) => { try { const f = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^([/\\])+/, '') || 'index.html'); if (!f.startsWith(root)) throw 0; const b = await readFile(f); a.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); a.end(b); } catch { a.writeHead(404); a.end(); } });
  server.listen(0, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/${demo ? '' : '?mine'}#${pack(y, yarn)}`; console.log(`See it in wool: ${url}\n(ctrl-c to stop)`);
    const [cmd, ...a] = process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', url] : process.platform === 'darwin' ? ['open', url] : ['xdg-open', url]; spawn(cmd, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  });
}
