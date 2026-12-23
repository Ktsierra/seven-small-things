// A greeting you can send: the globe is shaken, its tune plays, and both end up in a video.
import { play, stop, listen } from './tune.js';

// H.264 with AAC plays everywhere, phones included, so it comes first. WebKit makes just that when asked for a plain
// MP4, and can hand back an empty file when asked for it by name
const SIZE = 1080, KINDS = [.../Apple/.test(navigator.vendor) ? ['video/mp4'] : [], 'video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1.640028,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
export const canFilm = () => (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream ? '' : KINDS.find(k => MediaRecorder.isTypeSupported(k)) || '');

export class Film {
  /** globe: what to film. words: what to write above it. */
  constructor(globe, words, ink, name) {
    this.globe = globe; this.words = words; this.ink = ink; this.c = document.createElement('canvas'); this.c.width = this.c.height = SIZE; this.g = this.c.getContext('2d'); this.t = 0; this.bits = []; this.shakes = [0.3];
    const d = Math.min(devicePixelRatio || 1, 2); globe.resize(SIZE / d, SIZE / d, { x: 0, y: (SIZE / d) * 0.075, zoom: 0.83 });
    // one size for the whole film, as big as the words allow
    const g = this.g; let s = 128; do { g.font = `700 ${s}px "Sansita Swashed", Georgia, serif`; s -= 3; } while (g.measureText(words).width > SIZE * 0.88 && s > 30); this.font = g.font; this.base = 74 + s * 0.62;
    this.ear = listen(); const tune = play(name); this.long = Math.min(40, Math.max(8, tune + 1.6)); if (this.long > 11) this.shakes.push(this.long * 0.55);
    const type = canFilm(), stream = this.c.captureStream(30); stream.addTrack(this.ear.track); this.rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12e6, audioBitsPerSecond: 192e3 });
    this.rec.ondataavailable = e => { if (e.data.size) this.bits.push(e.data); };
    this.done = new Promise((ok, no) => { this.rec.onstop = () => { stop(); stream.getTracks().forEach(t => t.stop()); this.ear.done(); const film = new Blob(this.bits, { type: type.split(';')[0] }); this.cancelled ? no(new Error('cancelled')) : film.size < 5000 ? no(new Error('empty')) : ok(film); }; this.rec.onerror = () => { no(new Error('broken')); this.end(); }; });
    globe.frame(0); this.start = performance.now(); this.paint(); this.rec.start(500);      // resizing wiped the globe, and the first frame becomes the thumbnail
  }
  paint() { const g = this.g; g.drawImage(this.globe.r.domElement, 0, 0, SIZE, SIZE); g.font = this.font; g.textAlign = 'center'; g.fillStyle = this.ink; g.fillText(this.words, SIZE / 2, this.base); }
  /** Call right after the globe has drawn a frame. Returns true when it's time for a shake. */
  roll() { this.t = (performance.now() - this.start) / 1000; this.paint(); if (this.t >= this.long) this.end(); if (this.t > this.shakes[0]) { this.shakes.shift(); return true; } return false; }
  end() { if (this.rec.state !== 'inactive') this.rec.stop(); }
  cancel() { this.cancelled = true; this.end(); }
}
