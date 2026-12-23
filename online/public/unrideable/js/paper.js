// The result: tomorrow's front page. Drawn on a canvas so what you see is
// exactly the picture you share.
import { C, drawWheel, saddleShape, barsShape } from './scene.js';
import { REAR, FRONT, SHEET, buildFrame } from './build.js';

export const PAGE = { w: 1080, h: 1350 };
const F = (w, s) => `${w} ${s}px "Sofia Sans Extra Condensed", "Arial Narrow", sans-serif`;
const T = (w, s) => `${w} ${s}px "Sofia Sans", Arial, sans-serif`;

function wrap(g, text, width) {
  const lines = []; let line = '';
  for (const word of text.split(' ')) {
    const t = line ? line + ' ' + word : word;
    if (g.measureText(t).width > width && line) { lines.push(line); line = word; } else line = t;
  }
  lines.push(line);
  return lines;
}

function fit(g, text, width, max, min, rows) {
  for (let s = max; s > min; s -= 4) {
    g.font = F(900, s);
    const l = wrap(g, text, width);
    if (l.length <= rows && l.every(x => g.measureText(x).width <= width)) return { s, l };
  }
  g.font = F(900, min);
  return { s: min, l: wrap(g, text, width) };
}

export function drawDesign(g, drawing, opts = {}) {
  const f = buildFrame(drawing);
  g.lineCap = g.lineJoin = 'round';
  drawWheel(g, REAR.x, REAR.y, 0.4); drawWheel(g, FRONT.x, FRONT.y, 1.4);
  g.strokeStyle = C.ink; g.lineWidth = 3; g.setLineDash([6, 5]);
  for (const s of drawing.chain) { g.beginPath(); s.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); }
  g.setLineDash([]);
  const line = () => { for (const [a, b] of f.edges) { g.beginPath(); g.moveTo(f.joints[a].x, f.joints[a].y); g.lineTo(f.joints[b].x, f.joints[b].y); g.stroke(); } };
  g.strokeStyle = C.ink; g.lineWidth = 15; line();
  g.strokeStyle = opts.tube || C.celeste; g.lineWidth = 9; line();
  if (drawing.pedals) { const p = drawing.pedals; g.strokeStyle = C.ink; g.lineWidth = 6; g.beginPath(); g.moveTo(p.x - 20, p.y - 14); g.lineTo(p.x + 20, p.y + 14); g.stroke(); g.fillStyle = C.white; g.lineWidth = 4; g.beginPath(); g.arc(p.x, p.y, 12, 0, 7); g.fill(); g.stroke(); }
  if (drawing.saddle) saddleShape(g, drawing.saddle.x, drawing.saddle.y);
  if (drawing.bars) barsShape(g, drawing.bars.x, drawing.bars.y);
}

export function drawPaper(canvas, v, drawing, photo) {
  canvas.width = PAGE.w; canvas.height = PAGE.h;
  const g = canvas.getContext('2d');
  const M = 56, W = PAGE.w - M * 2;
  g.fillStyle = '#fbd7dc'; g.fillRect(0, 0, PAGE.w, PAGE.h);
  g.textBaseline = 'alphabetic';

  // masthead
  g.fillStyle = C.ink; g.textAlign = 'left'; g.font = F(900, 118); g.fillText('Il Pedale Rotto', M - 3, 130);
  g.textAlign = 'right'; g.font = T(600, 22);
  g.fillText('The daily paper of bicycles', PAGE.w - M, 96);
  g.fillText('that seemed right at the time', PAGE.w - M, 126);
  g.fillRect(M, 152, W, 7);

  // photo
  const probe = fit(g, v.head, W, 176, 90, 2);
  const py = 184, ph = probe.l.length > 1 ? 442 : 540;
  g.save(); g.beginPath(); g.rect(M, py, W, ph); g.clip();
  g.fillStyle = C.rosa; g.fillRect(M, py, W, ph);
  if (photo) {
    const s = Math.max(W / photo.width, ph / photo.height);
    g.drawImage(photo, M + W / 2 - (photo.width * s) / 2, py + ph * 0.5 - photo.height * s * 0.52, photo.width * s, photo.height * s);
  }
  g.restore();
  // distance, stamped on the photo
  g.font = F(900, 150); const num = String(v.metres), nw = g.measureText(num).width; g.font = F(900, 62); const uw = g.measureText('metres').width;
  g.fillStyle = C.yellow; g.fillRect(M, py + ph - 138, nw + uw + 58, 138);
  g.fillStyle = C.ink; g.textAlign = 'left'; g.font = F(900, 150); g.fillText(num, M + 20, py + ph - 18); g.font = F(900, 62); g.fillText('metres', M + 34 + nw, py + ph - 20);

  // headline
  const { s, l } = probe;
  g.font = F(900, s); let y = py + ph + 18 + s * 0.78;
  for (const row of l) { g.fillText(row, M - 3, y); y += s * 0.86; }
  y += -s * 0.86 + 56;
  g.font = T(500, 33);
  for (const row of wrap(g, v.sub, W)) { g.fillText(row, M, y); y += 42; }

  // bottom: the design, and the mechanic's report
  const by = Math.max(y + 2, 1016), bh = PAGE.h - by - 50;
  const dw = 420;
  g.fillStyle = C.white; g.fillRect(M, by, dw, bh);
  g.save(); g.beginPath(); g.rect(M, by, dw, bh); g.clip();
  const k = Math.min((dw - 24) / 510, (bh - 50) / 268);
  g.translate(M + dw / 2 - (SHEET.w / 2) * k, by + (bh - 40) / 2 - 219 * k + 2); g.scale(k, k);
  drawDesign(g, drawing); g.restore();
  g.fillStyle = C.ink; g.textAlign = 'center'; g.font = T(700, 23); g.fillText('The bicycle, as drawn', M + dw / 2, by + bh - 18);

  g.textAlign = 'left';
  const cx = M + dw + 36; let cy = by + 30;
  g.font = F(900, 44); g.fillText('The mechanic’s report', cx, cy + 6); cy += 46;
  for (const c of v.checks) {
    g.lineWidth = 6; g.lineCap = 'round'; g.strokeStyle = c.ok ? C.celesteDark : C.red; g.beginPath();
    if (c.ok) { g.moveTo(cx + 2, cy - 8); g.lineTo(cx + 10, cy); g.lineTo(cx + 25, cy - 18); } else { g.moveTo(cx + 4, cy - 18); g.lineTo(cx + 22, cy); g.moveTo(cx + 22, cy - 18); g.lineTo(cx + 4, cy); }
    g.stroke(); g.fillStyle = C.ink; g.font = T(600, 28); g.fillText(c.text, cx + 42, cy); cy += 40;
  }
  g.font = T(500, 21); cy += 6;
  for (const row of wrap(g, v.note, PAGE.w - M - cx)) { if (cy > PAGE.h - 40) break; g.fillText(row, cx, cy); cy += 27; }
}
