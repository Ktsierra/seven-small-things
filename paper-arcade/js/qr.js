// A QR code encoder, from the ISO 18004 standard. Text goes in as a list of
// segments, each stored in whichever mode suits it: 'bytes' (8 bits a character)
// or 'alnum' (5.5 bits, but only 0-9 A-Z space $ % * + - . / :).
const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

// error correction codewords per block, and number of blocks, by level and version
const ECC = {
  L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};
const BLOCKS = {
  L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
};
const LEVEL_BITS = { L: 1, M: 0, Q: 3 };

function rawModules(v) { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; }
export const capacity = (v, l) => Math.floor(rawModules(v) / 8) - ECC[l][v - 1] * BLOCKS[l][v - 1];

function encode(segs, v) {
  const bits = []; const put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >> i) & 1); };
  for (const { mode, text } of segs) {
    if (mode === 'alnum') {
      put(2, 4); put(text.length, v < 10 ? 9 : v < 27 ? 11 : 13);
      for (let i = 0; i < text.length; i += 2) { const a = ALNUM.indexOf(text[i]); if (i + 1 < text.length) put(a * 45 + ALNUM.indexOf(text[i + 1]), 11); else put(a, 6); }
    } else { const b = new TextEncoder().encode(text); put(4, 4); put(b.length, v < 10 ? 8 : 16); for (const x of b) put(x, 8); }
  }
  return bits;
}

// Reed-Solomon over GF(256)
const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
function divisor(n) { const r = new Array(n).fill(0); r[n - 1] = 1; let root = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = mul(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = mul(root, 2); } return r; }
function remainder(data, div) { const r = div.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); } return r; }

/** @returns {{size:number, version:number, level:string, get:(x:number,y:number)=>boolean}} */
export function qr(segs, { levels = ['Q', 'M', 'L'], min = 1, max = 40, prefer = 0 } = {}) {
  segs = (typeof segs === 'string' ? [{ mode: [...segs].every(c => ALNUM.includes(c)) ? 'alnum' : 'bytes', text: segs }] : segs).filter(s => s.text.length);
  // the strongest error correction that stays at or under the preferred size, else the smallest code that works
  let v, level, bits;
  const fits = (vv, l) => { bits = encode(segs, vv); return bits.length <= capacity(vv, l) * 8; };
  find: {
    if (prefer) for (const l of levels) for (v = min; v <= prefer; v++) if (fits(v, l)) { level = l; break find; }
    for (v = min; v <= max; v++) for (const l of prefer ? [levels[levels.length - 1]] : levels) if (fits(v, l)) { level = l; break find; }
    return null;
  }
  const cap = capacity(v, level) * 8;
  for (let i = 0; i < 4 && bits.length < cap; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < cap / 8; pad ^= 0xec ^ 0x11) data.push(pad);

  // split into blocks, add error correction, interleave
  const nb = BLOCKS[level][v - 1], ne = ECC[level][v - 1], raw = Math.floor(rawModules(v) / 8), short = nb - (raw % nb), shortLen = Math.floor(raw / nb), div = divisor(ne), blocks = [];
  for (let i = 0, k = 0; i < nb; i++) { const d = data.slice(k, k + shortLen - ne + (i < short ? 0 : 1)); k += d.length; const e = remainder(d, div); if (i < short) d.push(null); blocks.push(d.concat(e)); }
  const words = []; for (let i = 0; i < blocks[0].length; i++) for (const b of blocks) if (b[i] !== null) words.push(b[i]);

  const n = v * 4 + 17, m = new Uint8Array(n * n), fixed = new Uint8Array(n * n);
  const set = (x, y, on) => { m[y * n + x] = +on; fixed[y * n + x] = 1; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => { for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)), X = cx + x, Y = cy + y; if (X >= 0 && Y >= 0 && X < n && Y < n) set(X, Y, d !== 2 && d !== 4); } };
  finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
  if (v > 1) {
    const k = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (k * 2 - 2)) * 2, pos = [6]; for (let p = n - 7; pos.length < k; p -= step) pos.splice(1, 0, p);
    pos.forEach((cx, i) => pos.forEach((cy, j) => { if ((i === 0 && j === 0) || (i === 0 && j === k - 1) || (i === k - 1 && j === 0)) return; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1); }));
  }
  const format = mask => {
    const d = (LEVEL_BITS[level] << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412, bit = i => ((b >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i)); set(8, n - 8, true);
  };
  format(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const on = ((b >>> i) & 1) !== 0, a = n - 11 + (i % 3), q = Math.floor(i / 3); set(a, q, on); set(q, a, on); } }
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - k : k; if (!fixed[y * n + x] && i < words.length * 8) { m[y * n + x] = (words[i >>> 3] >>> (7 - (i & 7))) & 1; i++; } } }

  const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];
  const apply = k => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y * n + x] && MASKS[k](x, y) === 0) m[y * n + x] ^= 1; };
  const penalty = () => {
    let s = 0;
    for (const at of [(a, b) => m[a * n + b], (a, b) => m[b * n + a]]) for (let a = 0; a < n; a++) { let run = 1, h = ''; for (let b = 0; b < n; b++) { const c = at(a, b); h += c; if (b && c === at(a, b - 1)) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else run = 1; } for (const p of ['10111010000', '00001011101']) for (let q = h.indexOf(p); q >= 0; q = h.indexOf(p, q + 1)) s += 40; }
    let dark = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const c = m[y * n + x]; dark += c; if (x + 1 < n && y + 1 < n && c === m[y * n + x + 1] && c === m[(y + 1) * n + x] && c === m[(y + 1) * n + x + 1]) s += 3; }
    return s + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  };
  let best = 0, low = Infinity;
  for (let k = 0; k < 8; k++) { apply(k); format(k); const p = penalty(); if (p < low) { low = p; best = k; } apply(k); }
  apply(best); format(best);
  return { size: n, version: v, level, get: (x, y) => !!m[y * n + x] };
}
