// Trains our own creatures for every kind of ground, some better than others, so that the first person
// to race on the first day isn't alone. Writes src/house.js. Takes about a minute.
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ZOO } from '../public/first-steps/js/zoo.js';
import { WORLDS, GENES, attempt } from '../public/first-steps/js/world.js';
import { buildBody } from '../public/first-steps/js/body.js';
import { Learner } from '../public/first-steps/js/learn.js';
import { pack, unpack, tidy } from '../public/first-steps/js/share.js';

if (isMainThread) {
  const all = {}; await Promise.all(Object.keys(WORLDS).map(world => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: world }); w.on('message', m => { all[world] = m; }); w.on('error', no); w.on('exit', ok); })));
  writeFileSync(fileURLToPath(new URL('../src/house.js', import.meta.url)), `// Made by tools/house.mjs. Our own creatures, trained a little or a lot, for company when nobody else is around.\nexport const CREATURES = ${JSON.stringify(Object.fromEntries(Object.keys(WORLDS).map(w => [w, all[w]])), null, 2)};\n`);
  for (const [w, l] of Object.entries(all)) console.log(w, l.map(([n, , far]) => `${n} ${far.toFixed(1)}`).join(', '));
} else {
  const world = workerData, out = [], gens = [3, 26, 9, 16, 5]; let i = 0;
  for (const id of ['dog', 'table', 'worm', 'tall', 'star']) { const z = ZOO[id], d = unpack(pack({ ...z, world })), body = buildBody(d.strokes), l = new Learner(GENES, { pop: 20, seed: 11 + i }); let best = null; for (let g = 0; g < gens[i % 5]; g++) { const t = l.ask().map(tidy), r = t.map(q => attempt(body, q, world)); l.tell(t, r.map(q => q.score)); r.forEach((q, k) => { if (q.far > 0.3 && (!best || q.score > best.score)) best = { ...q, genes: t[k] }; }); } if (best) out.push([z.name, pack({ ...d, world, genes: best.genes }), Math.round(best.far * 100) / 100]); i++; }
  parentPort.postMessage(out);
}
