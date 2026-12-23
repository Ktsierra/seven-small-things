// Runs the real Worker, in the real runtime, with storage of its own.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export async function serve(port, vars = {}, keep = mkdtempSync(path.join(tmpdir(), 'online-')), config = 'wrangler.jsonc') {
  if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) throw new Error(`Something is already running on port ${port}, probably a server left over from an earlier test.`);
  const p = spawn(process.execPath, [path.join(here, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--config', config, '--port', port, '--ip', '127.0.0.1', '--inspector-port', '0', '--persist-to', keep, ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { cwd: here, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true }); all.add(p.pid);
  let log = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { log += d; }); const url = `http://127.0.0.1:${port}`;
  for (const end = Date.now() + 40_000; ;) { try { if ((await fetch(url + '/api/')).status === 404) break; } catch { /* not yet */ } if (Date.now() > end || p.exitCode !== null) throw new Error('The Worker didn’t start:\n' + log); await new Promise(r => setTimeout(r, 150)); }
  const stop = () => new Promise(done => { p.on('exit', done); try { process.kill(-p.pid, 'SIGTERM'); } catch { done(); } setTimeout(done, 4000); });
  return { url, keep, log: () => log, stop, async end() { await stop(); rmSync(keep, { recursive: true, force: true }); } };
}
// even a test that is cut short takes its server with it
const all = new Set(); for (const s of ['SIGTERM', 'SIGINT', 'exit']) process.on(s, () => { for (const p of all) try { process.kill(-p, 'SIGTERM'); } catch {} if (s !== 'exit') process.exit(1); });
export const wait = ms => new Promise(r => setTimeout(r, ms));
