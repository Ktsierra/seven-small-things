// Puts the seven pages together into public/, as they are, with one difference:
// their <meta name="server"> says "/", which switches the online parts on.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), from = path.dirname(here), to = path.join(here, 'public');
const PAGES = {
  'ugly-commits': ['index.html', 'style.css', 'js', 'docs/social.jpg'],
  'first-steps': ['index.html', 'style.css', 'js', 'docs/social.jpg'],
  nameville: ['index.html', 'style.css', 'js', 'vendor', 'docs/social.jpg'],
  'paper-arcade': ['index.html', 'style.css', 'js', 'vendor', 'sw.js', 'manifest.webmanifest', 'icons', 'docs/social.jpg'],
  unrideable: ['index.html', 'style.css', 'js', 'docs/social.jpg'],
  topfeeder: ['web/site', 'docs/social.jpg'],
  'long-line': ['web', 'docs/social.jpg'],
};
// only what changed is written, so a server that's running while you build never finds a page half gone
const kept = new Set(); let changed = 0;
const put = (b, data) => { kept.add(b); if (existsSync(b) && readFileSync(b).equals(data)) return; mkdirSync(path.dirname(b), { recursive: true }); writeFileSync(b, data); changed++; };
const copy = (a, b) => { if (!existsSync(a)) return; if (statSync(a).isDirectory()) { for (const f of readdirSync(a)) if (!f.startsWith('.')) copy(path.join(a, f), path.join(b, f)); return; } let data = readFileSync(a); if (path.basename(a) === 'index.html') data = Buffer.from(online(a, data.toString())); put(b, data); };
const online = (file, html) => html.replace(/<meta name="server" content="[^"]*">/, '<meta name="server" content="/">');
copy(path.join(from, 'index.html'), path.join(to, 'index.html')); copy(path.join(from, 'hub'), path.join(to, 'hub'));
for (const [name, list] of Object.entries(PAGES)) for (const f of list) copy(path.join(from, name, f), path.join(to, name, f));
for (const name of ['ugly-commits', 'first-steps', 'unrideable', 'long-line/web']) if (!readFileSync(path.join(to, name, 'index.html'), 'utf8').includes('<meta name="server" content="/">')) console.warn(`${name} has no <meta name="server">, so it stays offline`);
// what there is, for pages/copy.mjs
put(path.join(to, 'files.json'), Buffer.from(JSON.stringify(Object.fromEntries([...kept].map(f => [path.relative(to, f).split(path.sep).join('/'), createHash('sha256').update(readFileSync(f)).digest('hex')]).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1) + '\n'));
const sweep = d => { for (const f of readdirSync(d)) { const q = path.join(d, f); if (statSync(q).isDirectory()) { sweep(q); if (!readdirSync(q).length) rmSync(q, { recursive: true }); } else if (!kept.has(q)) { rmSync(q); changed++; } } };
if (existsSync(to)) sweep(to);
console.log(`public/ is ready, ${changed} file${changed === 1 ? '' : 's'} changed`);
