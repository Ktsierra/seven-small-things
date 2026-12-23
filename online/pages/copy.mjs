// Runs at Vercel, while it builds: brings the pages over from the Worker into site/, and checks every file.
// The two differ in where things are: the races and the drawing need the Worker's own address, because Vercel doesn't
// pass live connections on. Signing in with GitHub goes through Vercel (see make.mjs), so people never leave the page's address.
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [server, pages = 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL, to = 'site'] = process.argv.slice(2);
if (!/^https?:\/\/[\w.:-]+$/.test(server) || !/^https?:\/\/[\w-]+[\w.:-]*$/.test(pages) || pages.endsWith('/undefined') || pages === 'https://undefined') throw new Error(`Which addresses? node copy.mjs <server> <pages>. I have ${server} and ${pages}`);
const get = async name => {
  for (let i = 0; ; i++) try { const r = await fetch(`${server}/${name}`, { headers: { 'x-copying': '1' }, redirect: 'error', signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${name}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); }
  catch (e) { if (i === 3) throw e; await new Promise(r => setTimeout(r, 500 * 2 ** i)); }
};
const LIVE = ['first-steps/index.html', 'unrideable/index.html', 'long-line/web/index.html'];
const list = Object.entries(JSON.parse(await get('files.json'))), once = (s, a, b, what) => { if (s.split(a).length !== 2) throw new Error(what + ' is missing'); return s.replace(a, () => b); };
rmSync(to, { recursive: true, force: true });
const one = async ([name, hash]) => {
  // an index.html is served at its folder, and asking for it by name only sends you there
  let data = await get(name.replace(/(^|\/)index\.html$/, '$1')); if (createHash('sha256').update(data).digest('hex') !== hash) throw new Error(`${name} isn’t what it should be. Was the server being updated just now? Try again.`);
  if (/(^|\/)index\.html$/.test(name)) {
    let s = data.toString(); if (LIVE.includes(name)) s = once(s, '<meta name="server" content="/">', `<meta name="server" content="${server}">`, `The server in ${name}`);
    // links on social media need the whole address of the picture
    data = Buffer.from(s.replace(/(<meta property="og:image" content=")([^"]+)(">)/, (_, a, at, b) => a + new URL(at, `${pages}/${name}`).href + b));
  }
  const file = path.join(to, name); mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, data);
};
const queue = [...list]; await Promise.all(Array.from({ length: 8 }, async () => { for (let x; (x = queue.shift());) await one(x); }));
console.log(`${list.length} files, for ${pages}`);
