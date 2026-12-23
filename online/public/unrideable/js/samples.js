// Bicycles to try without drawing. Coordinates are sheet units (640 x 400).
const p = (...a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push({ x: a[i], y: a[i + 1] }); return o; };
const loop = (x0, y0, x1, y1, r) => {
  const o = [], a = Math.atan2(y1 - y0, x1 - x0);
  for (let i = 0; i <= 10; i++) { const t = a - Math.PI / 2 + (Math.PI * i) / 10; o.push({ x: x1 + Math.cos(t) * r, y: y1 + Math.sin(t) * r }); }
  for (let i = 0; i <= 10; i++) { const t = a + Math.PI / 2 + (Math.PI * i) / 10; o.push({ x: x0 + Math.cos(t) * r, y: y0 + Math.sin(t) * r }); }
  o.push({ ...o[0] });
  return o;
};

export const SAMPLES = {
  proper: {
    name: 'A real one',
    frame: [p(172, 262, 285, 268), p(285, 268, 240, 122), p(172, 262, 246, 142), p(246, 142, 418, 134), p(285, 268, 426, 162), p(468, 262, 408, 100)],
    saddle: { x: 236, y: 110 }, bars: { x: 408, y: 100 }, pedals: { x: 285, y: 268 },
    chain: [loop(172, 262, 285, 268, 17)],
  },
  classic: {
    name: 'The classic mistake',
    frame: [p(172, 262, 468, 262), p(172, 262, 250, 130), p(250, 130, 400, 130), p(400, 130, 468, 262), p(320, 262, 250, 130), p(400, 130, 392, 96)],
    saddle: { x: 250, y: 112 }, bars: { x: 392, y: 94 }, pedals: { x: 320, y: 266 },
    chain: [loop(172, 262, 468, 262, 20)],
  },
  noodle: {
    name: 'The noodle',
    frame: [p(172, 262, 240, 130), p(240, 130, 410, 120), p(410, 120, 468, 262)],
    saddle: { x: 300, y: 118 }, bars: { x: 412, y: 100 }, pedals: { x: 300, y: 270 },
    chain: [loop(172, 262, 300, 270, 16)],
  },
  velocipede: {
    name: 'Paris, 1863',
    frame: [p(172, 262, 262, 168), p(262, 168, 430, 164), p(172, 262, 438, 185), p(262, 168, 350, 210), p(290, 167, 284, 134), p(468, 262, 408, 104)],
    saddle: { x: 283, y: 128 }, bars: { x: 407, y: 104 }, pedals: { x: 468, y: 262 },
    chain: [],
  },
};
