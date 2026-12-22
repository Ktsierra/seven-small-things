// Finds a card in a camera picture or a photo.
let worker = null, proven = false, seq = 0; const waiting = new Map();
function hire() {
  try {
    worker = new Worker(new URL('./decoder.js', import.meta.url));
    worker.onmessage = e => { proven = true; waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); };
    worker.onerror = () => { worker = false; for (const f of waiting.values()) f(null); waiting.clear(); };
  } catch { worker = false; }          // some places that embed a page don't allow workers
}
const ask = img => new Promise(r => { const id = ++seq; waiting.set(id, r); const data = proven ? img.data.buffer : img.data.slice().buffer; worker.postMessage({ id, data, w: img.width, h: img.height }, [data]); });
let lib = null; const here = () => (lib ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../vendor/jsQR.js', import.meta.url); s.onload = () => ok(window.jsQR); s.onerror = no; document.head.append(s); }));
export async function decode(img) {
  if (worker === null) hire();
  if (worker) { const r = await ask(img); if (r) return r; }
  const r = (await here())(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' }); return { text: r ? r.data : null };
}

const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
const grab = (src, sx, sy, sw, sh, w, h) => { cv.width = w; cv.height = h; g.drawImage(src, sx, sy, sw, sh, 0, 0, w, h); return g.getImageData(0, 0, w, h); };

export async function fromPhoto(file) {
  const bmp = await createImageBitmap(file);
  for (const max of [1100, 1800, 700, 2600]) { const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), r = await decode(grab(bmp, 0, 0, bmp.width, bmp.height, Math.round(bmp.width * k), Math.round(bmp.height * k))); if (r.text) return r.text; }
  return null;
}

export class Camera {
  constructor() { this.turnstile = 0; this.video = document.createElement('video'); this.video.playsInline = true; this.video.muted = true; }
  async start() {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('none'), { name: 'NotFoundError' });
    // the permission question can stay open for as long as people like. If they moved on in
    // the meantime, let go of the camera again and don't touch whatever they're doing now
    const me = ++this.turnstile, late = () => Object.assign(new Error('too late'), { name: 'TooLate' });
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } } }); } catch (e) { throw me === this.turnstile ? e : late(); }
    if (me !== this.turnstile) { stream.getTracks().forEach(t => t.stop()); throw late(); }
    this.stream = stream;
    this.mirror = this.stream.getVideoTracks()[0].getSettings().facingMode !== 'environment';
    this.video.srcObject = stream; this.busy = false;
    try { await this.video.play(); } catch (e) { throw me === this.turnstile ? e : late(); }
  }
  get on() { return !!this.stream; }
  stop() { this.turnstile++; this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; this.video.srcObject = null; }
  /** Looks at the current picture. Alternates between the middle and the whole view. */
  async look() {
    const v = this.video; if (this.busy || !v.videoWidth) return null; this.busy = true;
    const s = Math.min(v.videoWidth, v.videoHeight), close = (this.turn = !this.turn), q = close ? s : s * 0.66, d = Math.min(900, Math.round(q));
    try { return (await decode(grab(v, (v.videoWidth - q) / 2, (v.videoHeight - q) / 2, q, q, d, d))).text; } finally { this.busy = false; }
  }
  /** The view as 128 x 128 greys for the console's own screen. */
  peek(out, SIZE) {
    const v = this.video; if (!v.videoWidth) return false; const s = Math.min(v.videoWidth, v.videoHeight);
    const d = grab(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, SIZE, SIZE).data, RAMP = [0, 1, 2, 3, 4], B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const i = (y * SIZE + (this.mirror ? SIZE - 1 - x : x)) * 4, l = ((d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15) / 255) * 4; const b = Math.floor(l); out[y * SIZE + x] = RAMP[Math.min(4, b + (l - b > (B[(y % 4) * 4 + (x % 4)] + 0.5) / 16 ? 1 : 0))]; }
    return true;
  }
}
