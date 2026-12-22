// The stage: a start ramp, cobbles, a climb, a hairpin, a rough descent, a sprint.
// Distances are metres, 1 m = PPM world units. y grows downward.
export const PPM = 80;

export const LANDMARKS = [
  { m: 9, name: 'Start ramp' },
  { m: 24, name: 'Cobbles' },
  { m: 52, name: 'The climb' },
  { m: 78, name: 'Hairpin' },
  { m: 96, name: 'The descent' },
  { m: 128, name: 'The jump' },
  { m: 160, name: 'Finish' },
];
export const HAIRPIN_M = 78;
export const FINISH_M = 160;

// [metres, height in metres]
const PROFILE = [
  [-14, 1.6], [0, 1.6], [1.5, 1.6], [11, 0.02], [13, 0], [24, 0], [40, 0.1], [46, 0.1],
  [52, 0.6], [60, 2.0], [68, 3.5], [74, 4.2], [82, 4.3], [90, 4.0], [100, 2.2], [112, 0.6],
  [120, 0.1], [124, 0.08], [128, 0.72], [133.5, -0.3], [138, -0.4], [142, -0.38], [160, 0], [215, 0],
];

function smooth(m) {
  let i = 1;
  while (i < PROFILE.length - 1 && PROFILE[i][0] < m) i++;
  const [x0, y0] = PROFILE[i - 1], [x1, y1] = PROFILE[i];
  let t = Math.max(0, Math.min(1, (m - x0) / (x1 - x0)));
  t = t * t * (3 - 2 * t);
  return y0 + (y1 - y0) * t;
}

// fades a rough patch in and out so it never starts with a kerb
const rough = (m, a, b) => Math.max(0, Math.min(1, m - a, b - m));

export function groundY(x) {
  const m = x / PPM;
  let h = smooth(m);
  h += rough(m, 24, 40) * (0.022 * Math.sin(m * 7.3) + 0.012 * Math.sin(m * 16.1));   // cobbles
  h += rough(m, 97, 119) * (0.035 * Math.sin(m * 3.1) + 0.02 * Math.sin(m * 7.7));    // broken tarmac
  return -h * PPM;
}

// What a bicycle that can't steer finds where the road bends away.
export const EDGE_X = (HAIRPIN_M + 3.4) * PPM;
export function cliffY(x) {
  if (x <= EDGE_X) return groundY(x);
  const t = Math.min(1, (x - EDGE_X) / 90);
  return groundY(EDGE_X) + t * 900 + Math.max(0, x - EDGE_X - 90) * 0.12;
}

export function normal(x, ground = groundY) {
  const s = (ground(x + 3) - ground(x - 3)) / 6;
  const l = Math.hypot(s, 1);
  return { x: s / l, y: -1 / l };
}
