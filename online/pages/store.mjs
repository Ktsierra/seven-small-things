// Puts the pages' files in a KV namespace, where the Worker finds them for pages/copy.mjs. Only for places where wrangler
// can't send them along with the Worker, such as behind a proxy that signs every request with your key: sending files
// needs a signature of its own. Afterwards it deploys the Worker without them.
//   node pages/store.mjs        (put the address of the pages in pages.txt first)
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './worker.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))), from = path.join(root, 'public'), TITLE = 'seven-things-files';
/** Writes what `wrangler kv bulk put` reads. */
export function entries(to) {
  const all = []; const walk = d => { for (const f of readdirSync(d)) { const q = path.join(d, f); if (statSync(q).isDirectory()) walk(q); else all.push({ key: path.relative(from, q).split(path.sep).join('/'), value: readFileSync(q).toString('base64'), base64: true }); } };
  walk(from); writeFileSync(to, JSON.stringify(all)); return all.length;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pages = readFileSync(path.join(root, 'pages.txt'), 'utf8').trim(), list = path.join(root, '.wrangler-files.json');
  const wrangler = (args, quiet) => execFileSync(process.execPath, [path.join(root, 'node_modules/wrangler/bin/wrangler.js'), ...args], { cwd: root, stdio: ['ignore', quiet ? 'pipe' : 'inherit', 'inherit'], encoding: 'utf8', env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } });
  const find = () => { const s = wrangler(['kv', 'namespace', 'list'], true); return JSON.parse(s.slice(s.indexOf('['))).find(n => n.title === TITLE)?.id; };
  let id = find(); if (!id) { wrangler(['kv', 'namespace', 'create', TITLE], true); id = find(); } if (!id) throw new Error('No store was made.');
  console.log(`${entries(list)} files into ${TITLE}`); try { wrangler(['kv', 'bulk', 'put', list, '--namespace-id', id, '--remote']); } finally { rmSync(list, { force: true }); }
  wrangler(['deploy', '--config', config(pages, { store: id })]);
}
