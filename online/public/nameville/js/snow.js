// Snow in a swirling liquid. The liquid has two moods: it keeps spinning after you
// stop turning the globe, and it stays agitated for a while after you shake it.
import { R } from './layout.js';

export class Snow {
  constructor(count, height) {
    this.n = count; this.height = height;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.size = new Float32Array(count);
    this.rest = new Float32Array(count);      // seconds left lying still, 0 = in the air
    this.spin = 0;                            // liquid turning relative to the glass
    this.stir = 0;                            // turbulence
    this.t = Math.random() * 100;
    for (let i = 0; i < count; i++) {
      this.size[i] = 0.55 + Math.random() ** 2 * 0.9;
      this.drop(i, Math.random() * 1.9 - 0.7);
      if (i > count * 0.42) { this.pos[i * 3 + 1] = height(this.pos[i * 3], this.pos[i * 3 + 2]) + 0.03; this.rest[i] = 4 + Math.random() * 60; }
    }
  }
  drop(i, top = 0.9) {
    const a = Math.random() * Math.PI * 2, y = top * R * 0.95, r = Math.sqrt(Math.random() * Math.max(0.05, 1 - (y / R) ** 2)) * R * 0.95;
    this.pos[i * 3] = Math.cos(a) * r; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = Math.sin(a) * r;
    this.vel[i * 3] = this.vel[i * 3 + 1] = this.vel[i * 3 + 2] = 0; this.rest[i] = 0;
  }
  // the globe turned by dYaw and was jolted by (jx, jy)
  push(dYaw, jx, jy) { this.spin -= dYaw; this.stir = Math.min(1.6, this.stir + Math.hypot(jx, jy)); this.jx = (this.jx || 0) - jx; this.jy = (this.jy || 0) - jy; }
  step(dt) {
    dt = Math.min(dt, 0.033); this.t += dt;
    const { pos, vel, rest, size, t } = this, T = this.stir, w = this.spin / Math.max(dt, 0.008) * 0.9;
    this.omega = (this.omega || 0) + (w - 0) * dt * 2.2; this.spin = 0;
    this.omega *= Math.exp(-dt * 0.5); this.stir *= Math.exp(-dt * 0.42);
    const jx = Math.max(-3, Math.min(3, (this.jx || 0) * 3)), jy = Math.max(-3, Math.min(3, (this.jy || 0) * 3)); this.jx = this.jy = 0;
    const G = 7 * Math.min(1.3, T), limit = R - 0.35, iR2 = 1 / (R * R);
    // phases of two swirls, one the size of the globe and one half that
    const k1 = 0.4, k2 = 0.83, a1 = t * 0.9, b1 = t * 0.7 + 2, c1 = t * 0.8 + 4, a2 = -t * 1.7, b2 = t * 1.5 + 1, c2 = -t * 1.3 + 3;
    const lift = T > 0.12 ? 1 - Math.exp(-dt * T * T * 9) : 0, om = this.omega, drag = 1 - Math.exp(-dt * 5);
    for (let i = 0; i < this.n; i++) {
      const q = i * 3; let x = pos[q], y = pos[q + 1], z = pos[q + 2];
      if (rest[i] > 0) {
        if (lift && Math.random() < lift) { rest[i] = 0; vel[q + 1] = 2 + T * 7 * Math.random(); vel[q] = (Math.random() - 0.5) * 5 * T; vel[q + 2] = (Math.random() - 0.5) * 5 * T; }
        else { rest[i] -= dt; if (rest[i] <= 0) this.drop(i, 0.55 + Math.random() * 0.4); continue; }
      }
      // The liquid. P is a sum of ABC flows, which have the handy property curl P = k P.
      // Fading P out towards the glass and taking the curl of the result gives a flow
      // with no divergence that runs along the wall and never into it:
      //   curl(f P) = f curl P + grad f x P,   f = 1 - r2 / R2
      let ux = 0, uy = 0, uz = 0;
      if (G > 0.05) {
        const p1x = Math.sin(k1 * z + a1) + Math.cos(k1 * y + c1), p1y = Math.sin(k1 * x + b1) + Math.cos(k1 * z + a1), p1z = Math.sin(k1 * y + c1) + Math.cos(k1 * x + b1);
        const p2x = 0.6 * (Math.sin(k2 * z + a2) + Math.cos(k2 * y + c2)), p2y = 0.6 * (Math.sin(k2 * x + b2) + Math.cos(k2 * z + a2)), p2z = 0.6 * (Math.sin(k2 * y + c2) + Math.cos(k2 * x + b2));
        const px = p1x + p2x, py = p1y + p2y, pz = p1z + p2z, f = 1 - (x * x + y * y + z * z) * iR2, g = -2 * iR2;
        ux = G * 1.9 * (f * (k1 * p1x + k2 * p2x) + g * (y * pz - z * py));
        uy = G * 1.9 * (f * (k1 * p1y + k2 * p2y) + g * (z * px - x * pz));
        uz = G * 1.9 * (f * (k1 * p1z + k2 * p2z) + g * (x * py - y * px));
      }
      ux += om * z + Math.sin(t * 0.6 + i) * 0.22; uz += -om * x + Math.cos(t * 0.5 + i * 1.7) * 0.22;
      uy -= 0.65 + size[i] * 0.75;
      vel[q] += (ux - vel[q]) * drag + jx; vel[q + 1] += (uy - vel[q + 1]) * drag + jy; vel[q + 2] += (uz - vel[q + 2]) * drag;
      x += vel[q] * dt; y += vel[q + 1] * dt; z += vel[q + 2] * dt;
      const d = Math.hypot(x, y, z);
      if (d > limit) { const f = limit / d; x *= f; y *= f; z *= f; const nx = x / limit, ny = y / limit, nz = z / limit, vn = vel[q] * nx + vel[q + 1] * ny + vel[q + 2] * nz; if (vn > 0) { vel[q] -= nx * vn; vel[q + 1] -= ny * vn; vel[q + 2] -= nz * vn; } }
      const h = this.height(x, z);
      if (y < h + 0.03) {
        if (y > h - 0.7 || h < -4) { y = h + 0.03; if (T < 0.5) { rest[i] = 3 + Math.random() * (i % 5 ? 26 : 5); vel[q] = vel[q + 1] = vel[q + 2] = 0; } else vel[q + 1] = Math.abs(vel[q + 1]) * 0.4 + T * 2; }
        else { x = pos[q]; z = pos[q + 2]; vel[q] *= -0.3; vel[q + 2] *= -0.3; }   // bumped into a wall
      }
      pos[q] = x; pos[q + 1] = y; pos[q + 2] = z;
    }
  }
}
