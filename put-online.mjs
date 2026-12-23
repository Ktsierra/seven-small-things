// Puts the server on your Cloudflare account. If the pages live at Vercel (online/pages.txt or PAGES says where), they go
// there, and otherwise to Cloudflare too. GitHub runs this after every push to main (.github/workflows/main.yml).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const online = path.join(path.dirname(fileURLToPath(import.meta.url)), 'online'), wrangler = path.join(online, 'node_modules/wrangler/bin/wrangler.js'), notes = path.join(online, '.wrangler-output.json');
const read = f => (existsSync(path.join(online, f)) ? readFileSync(path.join(online, f), 'utf8').trim() : ''), pages = process.env.PAGES || read('pages.txt'), { CI, VERCEL_TOKEN } = process.env;
// On GitHub anybody can read what this prints, and a workers.dev address has its owner's name in it. So there it stays quiet,
// and if something goes wrong it leaves the address out
const quiet = s => s.replace(/[\w.-]+\.workers\.dev/g, '<the server>').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<an address>');
const run = (what, args, o = {}) => { const r = spawnSync(what, args, { cwd: online, ...(CI ? { encoding: 'utf8' } : { stdio: 'inherit' }), ...o }); if (CI && r.status) console.error(quiet(`${r.stdout || ''}${r.stderr || ''}${r.error || ''}`)); return r.status ?? 1; };
if (!existsSync(wrangler)) { console.error('Run "npm install" in the online folder first.'); process.exit(1); }
if (run(process.execPath, ['build.mjs'])) process.exit(1);
const config = pages ? (await import('./online/pages/worker.mjs')).config(pages) : path.join(online, 'wrangler.jsonc');
rmSync(notes, { force: true });
const status = run(process.execPath, [wrangler, 'deploy', '--config', config], { env: { ...process.env, WRANGLER_OUTPUT_FILE_PATH: notes } });
if (status) process.exit(status);
const said = existsSync(notes) ? readFileSync(notes, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []; rmSync(notes, { force: true });
const address = said.flatMap(m => m.targets || []).map(t => (t.startsWith('http') ? t : 'https://' + t)).find(t => /^https:\/\/[\w.-]+$/.test(t)) || read('address.txt');
if (address) writeFileSync(path.join(online, 'address.txt'), address + '\n');
if (!pages) console.log(!address ? '\nIt’s up. The address is in the lines above.' : CI ? 'It’s up.' : `\nIt’s up: ${address}`);
else if (!address) { console.error('\nThe server is up, but I couldn’t tell its address, so the pages are still the old ones.'); process.exit(1); }
else {
  const at = (await import('./online/pages/site.mjs')).site(address, pages);
  if (!process.env.VERCEL_PROJECT_ID && !existsSync(path.join(at, '.vercel/project.json'))) { console.error('\nThe server is up. The pages at Vercel weren’t touched: this folder doesn’t know which project they are.'); process.exit(1); }
  console.log('The server is up. Now the pages, at Vercel.');
  if (run('npx', ['--yes', 'vercel@69', 'deploy', '--prod', '--yes', ...(VERCEL_TOKEN ? ['--token', VERCEL_TOKEN] : [])], { cwd: at, shell: process.platform === 'win32' })) process.exit(1);
  console.log(`It’s up: ${pages}`);
}
