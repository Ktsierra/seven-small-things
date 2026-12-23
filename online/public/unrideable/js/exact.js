// Browsers may round Math.sin, Math.hypot and friends as they please, and a ride is
// thousands of sums on top of each other, so one different last digit ends in a different
// ditch. Everything here is made of + - * / and square roots, which are exact by standard.
// That way your phone, somebody else's laptop and the server all see the same ride.
const TAU = Math.PI * 2, HALF = Math.PI / 2;

export const hyp = (x, y) => Math.sqrt(x * x + y * y);

export function sine(x) {
  x -= TAU * Math.floor(x / TAU + 0.5);                         // -pi .. pi
  if (x > HALF) x = Math.PI - x; else if (x < -HALF) x = -Math.PI - x;
  const q = x * x;
  return x * (1 + q * (-1 / 6 + q * (1 / 120 + q * (-1 / 5040 + q * (1 / 362880 - q / 39916800)))));
}
export const cosine = x => sine(x + HALF);

export function angle(y, x) {                                  // Math.atan2, near enough
  const ax = Math.abs(x), ay = Math.abs(y), big = Math.max(ax, ay); if (!big) return 0;
  let t = Math.min(ax, ay) / big, add = 0; if (t > 0.4142135623730951) { add = Math.PI / 4; t = (t - 1) / (t + 1); }
  const q = t * t; let a = add + t * (1 + q * (-1 / 3 + q * (1 / 5 + q * (-1 / 7 + q * (1 / 9 + q * (-1 / 11 + q * (1 / 13 - q / 15)))))));
  if (ay > ax) a = HALF - a; if (x < 0) a = Math.PI - a; return y < 0 ? -a : a;
}
