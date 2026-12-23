// The courses. Each one asks a bicycle a different question.
// Distances are metres, 1 m = PPM world units. y grows downward.
import { hyp, sine } from './exact.js';
export const PPM = 80;

// fades a rough patch in and out so it never starts with a kerb
const rough = (m, a, b) => Math.max(0, Math.min(1, m - a, b - m));
// a height profile: [metres, height in metres], with rounded corners
function smooth(P, m) {
  let i = 1; while (i < P.length - 1 && P[i][0] < m) i++;
  const [x0, y0] = P[i - 1], [x1, y1] = P[i]; let t = Math.max(0, Math.min(1, (m - x0) / (x1 - x0))); t = t * t * (3 - 2 * t); return y0 + (y1 - y0) * t;
}
const RAMP = [[-14, 1.6], [0, 1.6], [1.5, 1.6], [11, 0.02], [13, 0]];
// steps down (or up) from a to b, each with a slightly worn edge
const steps = (m, a, b, count, drop) => { if (m <= a) return 0; if (m >= b) return drop; const s = ((m - a) / (b - a)) * count, k = Math.floor(s), f = s - k; return (drop / count) * (k + (f < 0.86 ? 0 : (f - 0.86) / 0.14)); };

const LIST = [
  {
    id: 'stage', name: 'Stage 63', asks: 'Can it turn?', finish: 160, hairpin: 78, cheer: [[-4, 14], [60, 82], [116, 134], [146, 176]], stones: [[24, 40]],
    marks: [[9, 'Start ramp'], [24, 'Cobbles'], [52, 'The climb'], [78, 'Hairpin'], [96, 'The descent'], [128, 'The jump']],
    profile: [...RAMP, [24, 0], [40, 0.1], [46, 0.1], [52, 0.6], [60, 2.0], [68, 3.5], [74, 4.2], [82, 4.3], [90, 4.0], [100, 2.2], [112, 0.6], [120, 0.1], [124, 0.08], [128, 0.72], [133.5, -0.3], [138, -0.4], [142, -0.38], [160, 0], [215, 0]],
    bumps: m => rough(m, 24, 40) * (0.022 * sine(m * 7.3) + 0.012 * sine(m * 16.1)) + rough(m, 97, 119) * (0.035 * sine(m * 3.1) + 0.02 * sine(m * 7.7)),
  },
  {
    id: 'pave', name: 'Il pavé', asks: 'Will the frame hold?', finish: 150, cheer: [[-4, 14], [44, 56], [92, 104], [138, 166]], stones: [[18, 58], [68, 132]],
    marks: [[9, 'Start ramp'], [18, 'Sector one'], [62, 'A rest'], [68, 'Sector two'], [104, 'The bad bit']],
    profile: [...RAMP, [18, 0], [40, 0.25], [58, 0], [68, 0.1], [90, -0.2], [118, 0.15], [132, 0], [205, 0]],
    bumps: m => rough(m, 18, 58) * (0.0182 * sine(m * 6.1) + 0.0098 * sine(m * 14.9)) + rough(m, 68, 104) * (0.0238 * sine(m * 5.3) + 0.0112 * sine(m * 13.7)) + rough(m, 104, 132) * (0.035 * sine(m * 4.7) + 0.0112 * sine(m * 11.9)),
  },
  {
    id: 'muro', name: 'Il muro', asks: 'Can it climb?', finish: 130, push: 1.9, pace: 500, cheer: [[-4, 14], [34, 118], [122, 146]], stones: [[74, 92]],
    marks: [[9, 'Start ramp'], [30, 'It starts'], [52, 'It gets worse'], [74, 'The wall'], [97, 'The chapel']],
    profile: [...RAMP, [26, 0.05], [38, 1.4], [46, 2.9], [54, 4.0], [62, 6.0], [72, 8.6], [82, 12.2], [92, 15.4], [99, 16.4], [106, 16.5], [130, 16.2], [185, 16.2]],
    bumps: m => rough(m, 74, 92) * (0.012 * sine(m * 8.3)),
  },
  {
    id: 'scale', name: 'Le scale', asks: 'Can it take a beating?', finish: 140, cheer: [[-4, 14], [20, 44], [58, 82], [94, 122], [130, 156]], stones: [],
    marks: [[9, 'Start ramp'], [24, 'Church steps'], [56, 'Market steps'], [92, 'The long way down']],
    profile: [...RAMP, [140, 0], [200, 0]],
    bumps: m => -steps(m, 24, 36, 8, 1.05) - steps(m, 56, 72, 9, 1.6) - steps(m, 92, 114, 12, 2.35),
  },
  {
    id: 'porto', name: 'Il porto', asks: 'Can it fly?', finish: 150, cheer: [[-4, 14], [24, 34], [56, 64], [90, 98], [128, 166]], stones: [], water: -1.9,
    marks: [[9, 'Start ramp'], [27, 'First ferry'], [57, 'Second ferry'], [91, 'Mind the gap']],
    profile: [...RAMP, [34, 0], [36, -0.15], [64, -0.1], [66, -0.35], [98, -0.3], [100.5, -0.65], [150, -0.6], [210, -0.6]],
    gaps: [[34, 36.1, 0.55], [64, 66.4, 0.66], [98, 100.8, 0.8]], pace: 740, push: 1.3,
    bumps: () => 0,
  },
  {
    id: 'luna', name: 'La luna', asks: 'Can it land?', finish: 170, g: 0.34, cheer: [[-4, 14], [44, 56], [84, 96], [126, 140], [158, 186]], stones: [],
    marks: [[9, 'Start ramp'], [30, 'Small crater'], [62, 'Less small'], [104, 'Mare Crisium'], [146, 'One more']],
    profile: [...RAMP, [24, 0], [29, 0.75], [32, -0.55], [37, -0.6], [42, 0.1], [52, 0], [60, 1.15], [64, -0.9], [72, -1.0], [80, 0.2], [90, 0.1], [101, 1.6], [106, -1.3], [118, -1.4], [128, 0.3], [138, 0.2], [145, 1.0], [149, -0.3], [158, 0], [225, 0]],
    bumps: m => rough(m, 14, 160) * (0.014 * sine(m * 2.3) + 0.01 * sine(m * 5.9)),
  },
];

function course(c) {
  // a gap in the quay: a kicker before it, then nothing, then the other side
  const dip = m => { let h = 0; for (const [a, b, up] of c.gaps || []) { if (m > a - 9 && m <= a) { const t = (m - a + 9) / 9; h += up * t * t; } else if (m > a && m < b) h += -3.4; } return h; };
  // the wheels ask for the ground millions of times in a ride, so it is worked out once, every two units
  const A = -20 * PPM, N = Math.ceil(((c.finish + 90) * PPM - A) / 2), T = new Float64Array(N + 1); for (let i = 0; i <= N; i++) { const m = (A + i * 2) / PPM; T[i] = -(smooth(c.profile, m) + c.bumps(m) + (c.gaps ? dip(m) : 0)) * PPM; }
  const ground = x => { let t = (x - A) / 2; t = t < 0 ? 0 : t > N - 1 ? N - 1 : t; const i = Math.floor(t); return T[i] + (T[i + 1] - T[i]) * (t - i); };
  const edge = c.hairpin ? (c.hairpin + 3.4) * PPM : Infinity;                    // what a bicycle that can't steer finds where the road bends away
  const cliff = x => (x <= edge ? ground(x) : ground(edge) + Math.min(1, (x - edge) / 90) * 900 + Math.max(0, x - edge - 90) * 0.12);
  return { g: 1, push: 1, pace: 620, ...c, ground, cliff, edge, sea: c.water === undefined ? Infinity : -c.water * PPM };
}
export const COURSES = Object.fromEntries(LIST.map(c => [c.id, course(c)]));

export function normal(x, ground) {
  const s = (ground(x + 3) - ground(x - 3)) / 6, l = hyp(s, 1);
  return { x: s / l, y: -1 / l };
}
