// The same as serve.py, for computers with Node.js and no Python: this folder on http://localhost:8000
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.md': 'text/plain; charset=utf-8' };

const server = createServer((req, res) => {
  const end = (code, headers = {}) => { res.writeHead(code, headers); res.end(); };
  let file, info;
  try {
    const url = decodeURIComponent(req.url.split('?')[0]);
    file = path.join(here, url);
    if (file !== here && !file.startsWith(here + path.sep)) return end(404);
    info = statSync(file);
    if (info.isDirectory()) {
      if (!url.endsWith('/')) return end(301, { Location: `${req.url.split('?')[0]}/` });
      file = path.join(file, 'index.html'); info = statSync(file);
    }
  } catch { return end(404); }
  const headers = { 'Content-Type': types[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes' };
  // Safari only plays a video if it can ask for a piece of it
  const want = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  const first = want ? +want[1] : 0, last = want?.[2] ? Math.min(+want[2], info.size - 1) : info.size - 1;
  if (want && first > last) return end(416, { 'Content-Range': `bytes */${info.size}` });
  res.writeHead(want ? 206 : 200, { ...headers, 'Content-Length': last - first + 1, ...(want && { 'Content-Range': `bytes ${first}-${last}/${info.size}` }) });
  if (req.method === 'HEAD' || !info.size) return res.end();
  createReadStream(file, { start: first, end: last }).on('error', () => res.destroy()).pipe(res);
});

let port = 8000;
server.on('error', e => { if (e.code === 'EADDRINUSE' && ++port < 8020) server.listen(port, '127.0.0.1'); else { console.error(e.message); process.exit(1); } });
server.on('listening', () => {
  const url = `http://localhost:${port}/`;
  console.log(`Open ${url}  (close this window to stop)`);
  const [cmd, args] = { win32: ['cmd', ['/c', 'start', '', url]], darwin: ['open', [url]] }[process.platform] ?? ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore' }).on('error', () => {});
});
server.listen(port, '127.0.0.1');
