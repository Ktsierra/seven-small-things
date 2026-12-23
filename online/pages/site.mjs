// The pages as Vercel needs them, in .pages/: public/ with the addresses filled in, and a vercel.json.
//   node pages/site.mjs https://<the worker> https://<the pages>
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))), from = path.join(root, 'public');
// races and the drawing go straight to the Worker, because Vercel doesn't pass live connections on
const LIVE = ['first-steps', 'unrideable', 'long-line/web'];
// a page finds its own files only if its address ends in a slash
const AT = { 'ugly-commits': '', 'first-steps': '', nameville: '', 'paper-arcade': '', unrideable: '', topfeeder: 'web/site/', 'long-line': 'web/' };
const settings = server => ({
  $schema: 'https://openapi.vercel.sh/vercel.json', framework: null, installCommand: '', buildCommand: '', outputDirectory: '.',
  redirects: Object.entries(AT).flatMap(([dir, at]) => [`/${dir}`, ...(at ? [`/${dir}/`, `/${dir}/${at.slice(0, -1)}`] : [])].map(source => ({ source, destination: `/${dir}/${at}`, permanent: false }))),
  // signing in with GitHub stays at the address of the pages
  rewrites: [{ source: '/api/github/:path*', destination: `${server}/api/github/:path*` }],
});
const once = (s, a, b, where) => { if (s.split(a).length !== 2) throw new Error(`${a} isn’t in ${where} exactly once`); return s.replace(a, () => b); };
export function site(server, pages, to = path.join(root, '.pages')) {
  mkdirSync(to, { recursive: true }); for (const f of readdirSync(to)) if (f !== '.vercel') rmSync(path.join(to, f), { recursive: true });       // .vercel knows which project this is
  cpSync(from, to, { recursive: true }); writeFileSync(path.join(to, 'vercel.json'), JSON.stringify(settings(server), null, 2) + '\n');
  for (const dir of ['', ...Object.entries(AT).map(([d, at]) => path.posix.join(d, at))]) {
    const file = path.join(to, dir, 'index.html'), at = dir.replace(/\/$/, ''); let s = readFileSync(file, 'utf8');
    if (LIVE.includes(at)) s = once(s, '<meta name="server" content="/">', `<meta name="server" content="${server}">`, file);
    // links on social media need the whole address of the picture
    const picture = s.match(/<meta property="og:image" content="([^"]+)">/)?.[1]; if (!picture || !existsSync(path.join(to, dir, picture))) throw new Error(`${file} has no picture`);
    writeFileSync(file, once(s, `<meta property="og:image" content="${picture}">`, `<meta property="og:image" content="${new URL(picture, `${pages}/${at && at + '/'}`).href}">`, file));
  }
  return to;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [server, pages] = process.argv.slice(2); if (![server, pages].every(a => /^https:\/\/[\w.-]+$/.test(a))) { console.error('Which addresses? node pages/site.mjs https://<the worker> https://<the pages>'); process.exit(1); }
  site(server, pages); console.log('.pages/ is ready');
}
