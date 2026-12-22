// A drawing, packed into a link. Letters, digits and hyphens only.
import { simplify } from './build.js';
const A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const Q = 3; // sheet units per step: 214 x 134 grid
const num = p => Math.round(Math.max(0, Math.min(639, p.x)) / Q) + 214 * Math.round(Math.max(0, Math.min(399, p.y)) / Q);
const enc = p => { let n = num(p), s = ''; for (let i = 0; i < 3; i++) { s = A[n % 62] + s; n = Math.floor(n / 62); } return s; };
const dec = s => { let n = 0; for (const c of s) n = n * 62 + A.indexOf(c); return { x: (n % 214) * Q, y: Math.floor(n / 214) * Q }; };

function once(d) {
  const strokes = list => list.map(s => simplify(s, 5).slice(0, 400).map(enc).join('')).join('-');
  const dot = p => (p ? enc(p) : '0');
  return ['b1', dot(d.saddle), dot(d.bars), dot(d.pedals), String(d.frame.length), strokes(d.frame), strokes(d.chain)].filter(x => x !== '').join('-');
}
/** Packing something that came out of a link gives the same link back. Rounding can make
 *  another point redundant, so repeat until nothing changes. Points only ever go away, so it ends. */
export function pack(d) { for (let a = once(d); ;) { const b = once(unpack(a)); if (a === b) return a; a = b; } }

export function unpack(code) {
  const [v, s, b, p, n, ...rest] = code.replace(/^#/, '').split('-');
  if (v !== 'b1' || !/^\d+$/.test(n || '')) return null;
  const dot = c => (c === '0' ? null : dec(c));
  const line = t => { if (!/^[0-9a-zA-Z]+$/.test(t) || t.length % 3) return null; return t.match(/.{3}/g).map(dec); };
  const lines = rest.slice(0, 400).map(line);
  if (lines.includes(null)) return null;
  return { saddle: dot(s), bars: dot(b), pedals: dot(p), frame: lines.slice(0, +n), chain: lines.slice(+n) };
}
