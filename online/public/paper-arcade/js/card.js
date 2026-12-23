// What is actually printed: compressed bytecode with a checksum, written in the 43
// characters that a QR code stores compactly and that survive inside a web address.
const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$*+-./:';
const MARK = 'PA1';

const crc = b => { let c = 0xffff; for (const x of b) { c ^= x << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; } return c; };
async function pipe(b, stream) { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(stream)).arrayBuffer()); }

// two bytes become three characters: 43^3 = 79507, just over 65536
export function toText(b) { let s = ''; for (let i = 0; i < b.length; i += 2) { let v = i + 1 < b.length ? b[i] * 256 + b[i + 1] : b[i]; for (let k = i + 1 < b.length ? 3 : 2; k--;) { s += A[v % 43]; v = Math.floor(v / 43); } } return s; }
export function fromText(s) {
  const out = [];
  for (let i = 0; i < s.length; i += 3) { const g = s.slice(i, i + 3); let v = 0; for (let k = g.length; k--;) { const d = A.indexOf(g[k]); if (d < 0) throw new Error('That is not a game card.'); v = v * 43 + d; } if (g.length === 3) { if (v > 65535) throw new Error('This card is damaged.'); out.push(v >> 8, v & 255); } else if (g.length === 2 && v < 256) out.push(v); else throw new Error('This card is damaged.'); }
  return Uint8Array.from(out);
}

export async function pack(bytes) {
  const small = await pipe(bytes, new CompressionStream('deflate-raw')), squeezed = small.length < bytes.length;
  const body = squeezed ? small : bytes, c = crc(bytes);
  return MARK + toText(Uint8Array.from([squeezed ? 1 : 0, c >> 8, c & 255, ...body]));
}

/** Takes a scanned text or a link and returns the game's bytes, or throws in plain words. */
export async function unpack(text) {
  const at = text.lastIndexOf('#') + 1; let s = text.slice(at);
  try { s = decodeURIComponent(s); } catch {}
  if (!s.startsWith(MARK)) throw new Error('That is a QR code, but not a game card.');
  const b = fromText(s.slice(MARK.length));
  if (b.length < 4) throw new Error('This card is cut short.');
  let body = b.subarray(3);
  if (b[0] & 1) { try { body = await pipe(body, new DecompressionStream('deflate-raw')); } catch { throw new Error('This card is damaged.'); } }
  if (body.length > 65535 || crc(body) !== ((b[1] << 8) | b[2])) throw new Error('This card is damaged.');
  return body;
}

/** What to put in the QR code. With a site address, any phone camera can open the card. */
export function segments(text, site = '') { return site ? [{ mode: 'bytes', text: site + '#' }, { mode: 'alnum', text }] : [{ mode: 'alnum', text }]; }
