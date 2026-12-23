// The little that Vercel needs to hold the pages while the Worker stays on Cloudflare: two files, in .pages/
//   node pages/make.mjs https://<the worker> https://<the pages>
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// a page finds its own files only if its address ends in a slash
const AT = { 'ugly-commits': '', 'first-steps': '', nameville: '', 'paper-arcade': '', unrideable: '', topfeeder: 'web/site/', 'long-line': 'web/' };
export const settings = (server, pages = '') => ({
  $schema: 'https://openapi.vercel.sh/vercel.json', framework: null, installCommand: '', buildCommand: `node copy.mjs ${server} ${pages}`.trim(), outputDirectory: 'site',
  redirects: Object.entries(AT).flatMap(([dir, at]) => [`/${dir}`, ...(at ? [`/${dir}/`] : []), ...(at.includes('/') ? [`/${dir}/${at.slice(0, -1)}`] : [])].map(source => ({ source, destination: `/${dir}/${at}`, permanent: false }))),
  rewrites: [{ source: '/api/github/:path*', destination: `${server}/api/github/:path*` }],
});
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [server, pages] = process.argv.slice(2); if (![server, pages].every(a => /^https:\/\/[\w.-]+$/.test(a))) { console.error('Which addresses? node pages/make.mjs https://<the worker> https://<the pages>'); process.exit(1); }
  const to = path.join(path.dirname(here), '.pages'); mkdirSync(to, { recursive: true }); copyFileSync(path.join(here, 'copy.mjs'), path.join(to, 'copy.mjs')); writeFileSync(path.join(to, 'vercel.json'), JSON.stringify(settings(server, pages), null, 2) + '\n'); console.log(to);
}
