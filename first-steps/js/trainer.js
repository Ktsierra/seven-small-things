// A worker. Given a body and a stack of genes, it runs each attempt and reports the distance.
import { attempt } from './world.js';
let body = null, world = 'grass';
onmessage = e => { const m = e.data; if (m.body) { body = m.body; world = m.world; return; } postMessage({ id: m.id, from: m.from, scores: m.tries.map(g => attempt(body, g, world)) }); };
