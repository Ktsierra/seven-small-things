// The Worker's settings when the pages live at another address: the same as in wrangler.jsonc, except that it knows
// that address, leaves the pages at home, and sends anybody who visits its own address there.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export function config(pages, name = '.wrangler-pages.json') {
  const c = JSON.parse(readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8').replace(/(^|\s)\/\/.*$/gm, '$1'));
  delete c.assets; c.vars = { ...c.vars, PAGES: pages };
  const file = path.join(root, name); writeFileSync(file, JSON.stringify(c, null, 2) + '\n'); return file;
}
