// How git stores things: loose objects, packs, and the newer reftable. Only what it takes to read a commit.
const LEN = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], FAR = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const lenBits = i => (i < 8 || i === 28 ? 0 : (i - 4) >> 2), farBits = i => (i < 4 ? 0 : (i - 2) >> 1), ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
function codes(lens) { const n = new Uint16Array(16), at = new Uint16Array(17), sym = new Uint16Array(lens.length); for (const l of lens) if (l) n[l]++; for (let i = 1; i < 16; i++) at[i + 1] = at[i] + n[i]; lens.forEach((l, s) => { if (l) sym[at[l]++] = s; }); return { n, sym }; }
const FIXED = [codes([...Array(144).fill(8), ...Array(112).fill(9), ...Array(24).fill(7), ...Array(8).fill(8)]), codes(Array(30).fill(5))];
const torn = () => new Error('torn');

/** Undoes zlib. The browser's own DecompressionStream refuses whatever comes after an object in a pack, and starting one takes longer than a commit does here. */
export function inflate(b, p = 0, size = 0) {
  if ((b[p] & 15) !== 8 || ((b[p] << 8) | b[p + 1]) % 31) throw torn();
  p += 2; let out = new Uint8Array(size || 1024), w = 0, hold = 0, have = 0, last = 0;
  const bits = n => { while (have < n) { if (p >= b.length) throw torn(); hold |= b[p++] << have; have += 8; } const v = hold & ((1 << n) - 1); hold >>>= n; have -= n; return v; };
  const room = n => { if (w + n <= out.length) return; if (size) throw torn(); const o = new Uint8Array(Math.max(out.length * 2, w + n)); o.set(out); out = o; };
  const next = ({ n, sym }) => { let code = 0, first = 0, at = 0; for (let l = 1; l < 16; l++) { if (!have) { if (p >= b.length) throw torn(); hold = b[p++]; have = 8; } code |= hold & 1; hold >>>= 1; have--; const c = n[l]; if (code - c < first) return sym[at + code - first]; at += c; first = (first + c) << 1; code <<= 1; } throw torn(); };
  while (!last) {
    last = bits(1); const kind = bits(2); let lit, far;
    if (!kind) { hold = have = 0; const n = b[p] | (b[p + 1] << 8); p += 4; if (p + n > b.length) throw torn(); room(n); out.set(b.subarray(p, p + n), w); w += n; p += n; continue; }
    if (kind === 1) [lit, far] = FIXED;
    else if (kind === 2) {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, l = new Array(19).fill(0); for (let i = 0; i < nc; i++) l[ORDER[i]] = bits(3);
      const c = codes(l), all = []; while (all.length < nl + nd) { const s = next(c); if (s < 16) all.push(s); else { const v = s === 16 ? all[all.length - 1] : 0; for (let k = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); k; k--) all.push(v); } }
      lit = codes(all.slice(0, nl)); far = codes(all.slice(nl, nl + nd));
    } else throw torn();
    for (;;) {
      const s = next(lit); if (s < 256) { if (w >= out.length) room(1); out[w++] = s; continue; } if (s === 256) break;
      const n = LEN[s - 257] + bits(lenBits(s - 257)), f = next(far), d = FAR[f] + bits(farBits(f)); if (!(d <= w) || !n) throw torn(); room(n); for (let i = 0; i < n; i++, w++) out[w] = out[w - d];
    }
  }
  if (size && w !== size) throw torn(); out = out.subarray(0, w); out.end = p + 4; return out;       // four more bytes of checksum
}

/** A big file, read a megabyte at a time and only where somebody looks. A pack can be larger than memory. */
const PAGE = 1 << 20;
class Pages {
  constructor(blob, keep = 48) { this.blob = blob; this.size = blob.size; this.keep = keep; this.has = new Map(); }
  async page(i) { let p = this.has.get(i); if (p) this.has.delete(i); else { p = new Uint8Array(await this.blob.slice(i * PAGE, (i + 1) * PAGE).arrayBuffer()); if (this.has.size >= this.keep) this.has.delete(this.has.keys().next().value); } this.has.set(i, p); return p; }
  async bytes(at, n) {
    n = Math.min(n, this.size - at); if (at < 0 || n <= 0) throw torn(); const i = Math.floor(at / PAGE), from = at - i * PAGE;
    return from + n <= PAGE ? (await this.page(i)).subarray(from, from + n) : new Uint8Array(await this.blob.slice(at, at + n).arrayBuffer());
  }
}

// the number format git uses for "so far back" in a pack, and for everything in a reftable
const varint = (b, p) => { let c = b[p++], v = c & 127; while (c & 128) { c = b[p++]; v = (v + 1) * 128 + (c & 127); } return [v, p]; };
const u32 = (b, p) => b[p] * 16777216 + ((b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]), u64 = (b, p) => u32(b, p) * 4294967296 + u32(b, p + 4);
const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
export const hex = b => { let s = ''; for (const x of b) s += HEX[x]; return s; };
const unhex = s => { const b = new Uint8Array(s.length / 2); for (let i = 0; i < b.length; i++) b[i] = parseInt(s.substr(i * 2, 2), 16); return b; };
export const COMMIT = 1, TAG = 4, KIND = { commit: 1, tree: 2, blob: 3, tag: 4 };

/** One pack and its index. `wide` is the length of an object's name: 20 bytes, or 32 with SHA-256. */
export class Pack {
  constructor(idx, pack, wide) { this.idx = new Pages(idx, 64); this.data = new Pages(pack); this.wide = wide; this.names = []; this.near = new Map(); }
  async open() {
    const h = await this.idx.bytes(0, 1032); if (u32(h, 0) !== 0xff744f63 || u32(h, 4) !== 2) throw torn();
    this.fan = Array.from({ length: 256 }, (_, i) => u32(h, 8 + i * 4)); this.n = this.fan[255]; return this;
  }
  /** Where in the pack an object starts, or -1. */
  async find(id) {
    const k = unhex(id), b = k[0], w = this.wide, lo = b ? this.fan[b - 1] : 0, n = this.fan[b] - lo; if (!n) return -1;
    const l = this.names[b] ??= await this.idx.bytes(1032 + lo * w, n * w); let a = 0, z = n;
    while (a < z) { const m = (a + z) >> 1; let c = 0; for (let i = 1; i < w && !c; i++) c = l[m * w + i] - k[i]; if (!c) return this.where(lo + m); if (c < 0) a = m + 1; else z = m; }
    return -1;
  }
  async where(i) {
    const small = 1032 + this.n * (this.wide + 4), o = u32(await this.idx.bytes(small + i * 4, 4), 0); if (o < 0x80000000) return o;
    return u64(await this.idx.bytes(small + this.n * 4 + (o - 0x80000000) * 8, 8), 0);
  }
  /** The object at a place: its kind, and what's in it if it's a commit or a tag. Most are stored as changes to another one. */
  async at(at, other) {
    const todo = []; let kind, data; const start = at;
    for (;;) {
      const got = this.near.get(at); if (got) { [kind, data] = got; break; }
      const h = await this.data.bytes(at, 64); let p = 0, c = h[p++], size = c & 15, m = 16; kind = (c >> 4) & 7; while (c & 128) { c = h[p++]; size += (c & 127) * m; m *= 128; }
      const zip = q => this.data.bytes(at + q, size + (size >> 9) + 64);     // no zlib stream is longer than this
      if (kind === 6) { const [back, q] = varint(h, p); todo.push(inflate(await zip(q), 0, size)); at -= back; continue; }
      if (kind === 7) { const id = hex(h.subarray(p, p + this.wide)); todo.push(inflate(await zip(p + this.wide), 0, size)); const o = await this.find(id); if (o >= 0) { at = o; continue; } [kind, data] = (await other(id)) || []; if (!data) throw torn(); break; }
      if (kind !== COMMIT && kind !== TAG) return [kind, null];
      data = inflate(await zip(p), 0, size); break;
    }
    if (todo.length && !data) return [kind, null];
    while (todo.length) data = patch(data, todo.pop());
    if (this.near.size > 4000) this.near.delete(this.near.keys().next().value); this.near.set(start, [kind, data]); return [kind, data];
  }
}
function patch(from, d) {
  let p = 0, w = 0; const size = () => { let v = 0, m = 1, c; do { c = d[p++]; v += (c & 127) * m; m *= 128; } while (c & 128); return v; };
  if (size() !== from.length) throw torn(); const out = new Uint8Array(size());
  while (p < d.length) {
    const c = d[p++]; if (!(c & 128)) { if (!c) throw torn(); out.set(d.subarray(p, p + c), w); p += c; w += c; continue; }
    let o = 0, n = 0; for (let i = 0; i < 4; i++) if (c & (1 << i)) o += d[p++] * 2 ** (i * 8); for (let i = 0; i < 3; i++) if (c & (16 << i)) n |= d[p++] << (i * 8); n ||= 65536;
    out.set(from.subarray(o, o + n), w); w += n;
  }
  if (w !== out.length) throw torn(); return out;
}

/** A loose object: the same, in a file of its own. */
export function loose(b) { const o = inflate(b), z = o.indexOf(0), kind = KIND[text(o.subarray(0, z)).split(' ')[0]]; return [kind, kind === COMMIT || kind === TAG ? o.subarray(z + 1) : null]; }
const utf = new TextDecoder(); export const text = b => utf.decode(b);

/** One reftable: calls ref(name, id or null) for each branch and tag, and who(email) for each line in the log. */
export function reftable(b, ref, who) {
  if (text(b.subarray(0, 4)) !== 'REFT' || b[4] > 2) throw torn(); const v2 = b[4] === 2, block = (b[5] << 16) | (b[6] << 8) | b[7], wide = v2 && text(b.subarray(24, 28)) === 's256' ? 32 : 20;
  const head = v2 ? 28 : 24, foot = b.length - (v2 ? 72 : 68), logs = b[head] === 0x67 ? 0 : u64(b, foot + head + 24) || foot, len = p => (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3];
  // each name only says how it differs from the one before
  const names = (r, p, end, each) => { let name = new Uint8Array(0); while (p < end) { let same, x; [same, p] = varint(r, p); [x, p] = varint(r, p); const n = x >> 3, next = new Uint8Array(same + n); next.set(name.subarray(0, same)); next.set(r.subarray(p, p + n), same); name = next; p = each(name, x & 7, p + n); } };
  for (let p = 0; p < foot;) {
    const at = p ? p : head; if (b[at] !== 0x72) break; const end = p + len(at), n = (b[end - 2] << 8) | b[end - 1];
    names(b, at + 4, end - 2 - n * 3, (name, kind, q) => { [, q] = varint(b, q); if (kind === 3) { const [l, s] = varint(b, q); return s + l; } ref(text(name), kind ? hex(b.subarray(q, q + wide)) : null); return q + kind * wide; });
    p = len(at) < block && b[end] === 0 ? p + block : end;       // blocks may be padded, or not
  }
  for (let p = logs; p < foot;) {
    const at = p ? p : head; if (b[at] !== 0x67) break; const size = len(at) - (at - p) - 4, r = inflate(b, at + 4, size), n = (r[size - 2] << 8) | r[size - 1];
    names(r, 0, size - 2 - n * 3, (_, kind, q) => { if (!kind) return q; let l; q += 2 * wide; [l, q] = varint(r, q); q += l; [l, q] = varint(r, q); who(text(r.subarray(q, q + l))); q += l; [, q] = varint(r, q); q += 2; [l, q] = varint(r, q); return q + l; });
    p = r.end;
  }
}
