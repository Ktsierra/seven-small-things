// Creatures to borrow. Coordinates are on the 520 by 380 sheet.
const line = (...p) => p, ring = (cx, cy, rx, ry, n = 22, a0 = 0) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (i / n) * Math.PI * 2; return [Math.round(cx + rx * Math.cos(a)), Math.round(cy + ry * Math.sin(a))]; }).flat();
export const ZOO = {
  dog: { name: 'Dog', strokes: [{ c: 0, w: 26, p: ring(250, 190, 100, 42) }, { c: 0, w: 26, p: line(175, 215, 170, 330) }, { c: 0, w: 26, p: line(320, 215, 325, 330) }, { c: 0, w: 26, p: ring(375, 130, 42, 34) }, { c: 0, w: 22, p: line(155, 175, 105, 120) }], eyes: [{ x: 385, y: 122, r: 13 }] },
  table: { name: 'Table', strokes: [{ c: 3, w: 34, p: line(110, 170, 410, 170) }, { c: 3, w: 28, p: line(135, 170, 135, 320) }, { c: 3, w: 28, p: line(385, 170, 385, 320) }], eyes: [{ x: 330, y: 166, r: 14 }, { x: 368, y: 166, r: 14 }] },
  blob: { name: 'Potato', strokes: [{ c: 4, w: 24, p: [120, 260, 130, 180, 190, 130, 280, 120, 360, 150, 400, 220, 390, 290, 320, 320, 200, 325, 140, 305, 120, 260] }], eyes: [{ x: 320, y: 200, r: 18 }, { x: 362, y: 206, r: 15 }] },
  worm: { name: 'Worm', strokes: [{ c: 1, w: 40, p: [80, 300, 140, 290, 200, 300, 260, 290, 320, 300, 380, 290, 430, 285] }], eyes: [{ x: 432, y: 276, r: 11 }] },
  tall: { name: 'Giraffe', strokes: [{ c: 5, w: 26, p: ring(230, 220, 78, 34) }, { c: 5, w: 24, p: line(170, 240, 165, 350) }, { c: 5, w: 24, p: line(285, 240, 292, 350) }, { c: 5, w: 26, p: line(290, 200, 345, 60) }, { c: 5, w: 28, p: line(345, 60, 395, 72) }], eyes: [{ x: 358, y: 56, r: 11 }] },
  star: { name: 'Star', strokes: [{ c: 2, w: 28, p: [260, 60, 300, 160, 410, 165, 322, 232, 355, 340, 260, 278, 165, 340, 198, 232, 110, 165, 220, 160, 260, 60] }], eyes: [{ x: 242, y: 196, r: 13 }, { x: 280, y: 196, r: 13 }] },
};
