// Things to keep: a big picture, and a real chart you could knit from.
import { COLS, ROWS, inside, SLEEVE } from './chart.js';
import { Sweater, SHAPE } from './sweater.js';

const HEAD = '"Bagel Fat One", sans-serif', TEXT = 'Gabarito, sans-serif';
const headline = (y, mine) => (mine ? `My ${y.name}, in ugly commits` : y.who ? `${y.who}’s ${y.name}, in ugly commits` : 'Ugly Commits');
export function picture(pattern, yarn, y, mine) {
  const u = 11.4, s = new Sweater(pattern, yarn, u); s.knit(9999); const c = document.createElement('canvas'); c.width = 2400; c.height = 2400; const g = c.getContext('2d'); g.fillStyle = yarn.wall; g.fillRect(0, 0, 2400, 2400);
  const w = document.createElement('canvas'); w.width = s.W; w.height = s.Hh; s.draw(w.getContext('2d')); const x = (2400 - s.W) / 2; g.save(); g.shadowColor = '#0007'; g.shadowBlur = 70; g.shadowOffsetY = 50; g.drawImage(w, x, 90); g.restore();
  g.fillStyle = '#fff1d6'; g.textAlign = 'center'; g.font = `400 150px ${HEAD}`; g.fillText(headline(y, mine), 1200, 2050, 2200); g.font = `500 52px ${TEXT}`; g.fillText('Every motif is a number. Trees are months, squares are days, the red nose is the busiest', 1200, 2160, 2240); g.fillText(`weekday, and each stripe on the sleeve is ${pattern.marks.each === 1 ? 'a day' : `${pattern.marks.each} days`} of the longest streak (${y.streak.n}).`, 1200, 2230, 2240); void SHAPE; return c;
}

const MARKS = ['', '·', '×', '○', '■', '', '△', '+', '◇', '●'], NAMES = ['Main', 'Light', 'Bright', 'Second bright', 'Dark', 'Square, no commits', 'Square, a few', 'Square, some', 'Square, many', 'Square, a lot'];
export function chart(pattern, yarn, y) {
  const S = 20, T = 17, X = 90, Y = 250, gap = 130, c = document.createElement('canvas'); c.width = X + COLS * S + gap + SLEEVE.cols * S + 90; c.height = Y + ROWS * T + 130; const g = c.getContext('2d'); g.fillStyle = '#fffdf8'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#22201e'; g.font = `400 84px ${HEAD}`; g.fillText('Ugly Commits', X, 120); g.font = `500 32px ${TEXT}`; g.fillText(`Knit from the bottom up, one square a stitch. Front: ${COLS} stitches by ${ROWS} rows. ${y.total.toLocaleString('en')} commits, up to ${y.end}.`, X, 180);
  const dark = h => { const [r, a, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return r * 0.3 + a * 0.6 + b * 0.1 < 140; };
  const piece = (p, x0, y0, there) => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '13px Arial'; for (let r = 0; r < p.rows; r++) for (let x = 0; x < p.cols; x++) { if (!there(x, r)) continue; const k = p.get(x, r), px = x0 + x * S, py = y0 + (p.rows - 1 - r) * T; g.fillStyle = yarn.c[k]; g.fillRect(px, py, S, T); if (MARKS[k]) { g.fillStyle = dark(yarn.c[k]) ? '#ffffffb0' : '#000000a0'; g.fillText(MARKS[k], px + S / 2, py + T / 2 + 1); } }
    for (let x = 0; x <= p.cols; x++) { g.fillStyle = x % 10 ? '#0000002e' : '#000000a0'; g.fillRect(x0 + x * S, y0, x % 10 ? 1 : 2, p.rows * T); } for (let r = 0; r <= p.rows; r++) { g.fillStyle = r % 10 ? '#0000002e' : '#000000a0'; g.fillRect(x0, y0 + (p.rows - r) * T, p.cols * S, r % 10 ? 1 : 2); }
    g.fillStyle = '#22201e'; g.font = `700 20px ${TEXT}`; for (let r = 10; r <= p.rows; r += 10) g.fillText(r, x0 - 26, y0 + (p.rows - r) * T + 9); for (let x = 10; x <= p.cols; x += 10) g.fillText(x, x0 + x * S - S / 2, y0 + p.rows * T + 24); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  };
  piece(pattern.body, X, Y, inside); const sx = X + COLS * S + gap, sy = Y + (ROWS - SLEEVE.rows) * T; piece(pattern.right, sx, sy, () => true); g.font = `700 32px ${TEXT}`; g.fillText('Sleeve, make two', sx, sy - 20);
  let k = 0; for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) { const px = sx + (k % 2) * 420, py = Y + 6 + Math.floor(k / 2) * 58; g.fillStyle = yarn.c[i]; g.fillRect(px, py, 44, 38); g.strokeStyle = '#22201e'; g.lineWidth = 2; g.strokeRect(px, py, 44, 38); g.fillStyle = dark(yarn.c[i]) ? '#fff' : '#000'; g.textAlign = 'center'; g.font = '22px Arial'; g.fillText(MARKS[i], px + 22, py + 27); g.textAlign = 'left'; g.fillStyle = '#22201e'; g.font = `500 27px ${TEXT}`; g.fillText(NAMES[i], px + 58, py + 29); k++; }
  g.font = `500 27px ${TEXT}`; g.fillText('Any wool will do. That’s the point.', X, c.height - 36); return c;
}

// ---------------------------------------------------------------- film
/** What this browser can record. MP4 is what other places accept, so that comes first. */
// WebKit makes H.264 when asked for a plain MP4, and can hand back an empty file when asked for it by name
export const film = () => (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream ? '' : [.../Apple/.test(navigator.vendor) ? ['video/mp4'] : [], 'video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '');
const HOLD = 0.5, KNIT = 3.6, SHOW = 3.2; export const RUNS = HOLD + KNIT + SHOW;
const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

/** Paints second t of the film. It opens on the finished sweater, because that frame becomes the thumbnail. */
export function reel(pattern, yarn, y, mine, size = 1080) {
  const u = (size * 0.94) / SHAPE.w, done = new Sweater(pattern, yarn, u), work = new Sweater(pattern, yarn, u), c = document.createElement('canvas'), w = document.createElement('canvas'), g = c.getContext('2d'), h = w.getContext('2d'); c.width = c.height = size; w.width = done.W; w.height = done.Hh; done.knit(ROWS);
  // soft shadows are the slow part, so the finished sweater gets its shadow once, not in every frame
  const hung = document.createElement('canvas'), k = hung.getContext('2d'), pad = Math.round(size * 0.09); hung.width = done.W + pad * 2; hung.height = done.Hh + pad * 2;
  const hang = (to, x, y) => { to.save(); to.shadowColor = '#0006'; to.shadowBlur = size * 0.03; to.shadowOffsetY = size * 0.02; to.drawImage(w, x, y); to.restore(); }; done.draw(h); hang(k, pad, pad);
  const frame = t => {
    const knitting = t >= HOLD && t < HOLD + KNIT, after = t - HOLD - KNIT, sway = after > 0 ? 0.035 * Math.sin(after * 5.2) * Math.exp(-after * 1.1) : 0, words = t < HOLD ? 1 : smooth(after / 0.5);
    g.fillStyle = yarn.wall; g.fillRect(0, 0, size, size); g.save(); g.translate(size / 2, size * 0.075 + 12 * u);
    if (knitting) { work.knit(((t - HOLD) / KNIT) * ROWS * 0.995); work.draw(h); g.drawImage(w, -w.width / 2, -12 * u); } else { g.rotate(sway); g.drawImage(hung, -w.width / 2 - pad, -12 * u - pad); } g.restore();
    if (words) { g.globalAlpha = words; g.fillStyle = '#fff1d6'; g.textAlign = 'center'; g.font = `400 ${size * 0.066}px ${HEAD}`; g.fillText(headline(y, mine), size / 2, size * 0.885, size * 0.92); g.font = `500 ${size * 0.028}px ${TEXT}`; g.fillText('Every tree, square, stripe and red nose is a number.', size / 2, size * 0.94, size * 0.92); g.globalAlpha = 1; }
  };
  return { canvas: c, frame };
}
/** Films it in real time and returns the video. */
export function movie(pattern, yarn, y, mine, tick = () => {}) {
  return new Promise((ok, no) => {
    const type = film(), { canvas, frame } = reel(pattern, yarn, y, mine), bits = []; frame(0); const stream = canvas.captureStream(30), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 14e6 }); let start = 0, away = 0;
    // nothing is drawn while the page is hidden, so stop the film as well and carry on afterwards
    const seen = () => { if (rec.state === 'inactive') return; if (document.hidden) { away = performance.now(); rec.pause(); } else if (away) { start += performance.now() - away; away = 0; rec.resume(); } }; document.addEventListener('visibilitychange', seen);
    rec.ondataavailable = e => { if (e.data.size) bits.push(e.data); }; rec.onerror = no; rec.onstop = () => { document.removeEventListener('visibilitychange', seen); stream.getTracks().forEach(t => t.stop()); const b = new Blob(bits, { type: type.split(';')[0] }); b.size < 5000 ? no(new Error('empty')) : ok(b); };
    const step = now => { if (away) return requestAnimationFrame(step); start ||= now; const t = (now - start) / 1000; try { frame(Math.min(t, RUNS)); } catch (e) { rec.stop(); no(e); return; } tick(Math.min(1, t / RUNS)); if (t < RUNS + 0.1) requestAnimationFrame(step); else rec.stop(); };
    rec.start(500); requestAnimationFrame(step);
  });
}
