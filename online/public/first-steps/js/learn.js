// CMA-ES: a way of getting better at something you can only measure.
// It keeps a cloud of guesses, tries a handful, moves the cloud towards the ones that
// went well, and learns which genes ought to change together.
export class Learner {
  constructor(n, { sigma = 0.6, mean = null, pop = 0, seed = 1 } = {}) {
    this.n = n; this.seed = seed; this.pop = pop || 4 + Math.floor(3 * Math.log(n)); const mu = Math.floor(this.pop / 2);
    let w = Array.from({ length: mu }, (_, i) => Math.log(this.pop / 2 + 0.5) - Math.log(i + 1)); const s = w.reduce((a, b) => a + b); this.w = w = w.map(v => v / s); this.mu = mu;
    const me = this.me = 1 / w.reduce((a, b) => a + b * b, 0);
    this.cc = (4 + me / n) / (n + 4 + (2 * me) / n); this.cs = (me + 2) / (n + me + 5); this.c1 = 2 / ((n + 1.3) ** 2 + me); this.cm = Math.min(1 - this.c1, (2 * (me - 2 + 1 / me)) / ((n + 2) ** 2 + me)); this.damps = 1 + 2 * Math.max(0, Math.sqrt((me - 1) / (n + 1)) - 1) + this.cs;
    this.chi = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n));
    this.reset(mean || new Array(n).fill(0), sigma); this.best = null; this.gen = 0;
  }
  reset(mean, sigma) { const n = this.n; this.mean = Array.from(mean); this.sigma = sigma; this.pc = new Array(n).fill(0); this.ps = new Array(n).fill(0); this.C = eye(n); this.B = eye(n); this.D = new Array(n).fill(1); this.stale = 0; }
  rnd() { let t = (this.seed = (this.seed + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  gauss() { return Math.sqrt(-2 * Math.log(this.rnd() || 1e-9)) * Math.cos(2 * Math.PI * this.rnd()); }
  ask() { const { n, B, D, mean, sigma } = this; return Array.from({ length: this.pop }, () => { const z = D.map(d => d * this.gauss()); return mean.map((m, i) => { let s = 0; for (let j = 0; j < n; j++) s += B[i][j] * z[j]; return m + sigma * s; }); }); }
  /** tries: the guesses from ask(), scores: how well each one did (bigger is better) */
  tell(tries, scores) {
    const { n, w, mu, cs, cc, c1, cm, me, B, D } = this, order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a]), old = this.mean; this.gen++;
    if (!this.best || scores[order[0]] > this.best.score) this.best = { score: scores[order[0]], genes: tries[order[0]].slice(), gen: this.gen };
    this.mean = old.map((_, i) => { let s = 0; for (let k = 0; k < mu; k++) s += w[k] * tries[order[k]][i]; return s; });
    const y = this.mean.map((m, i) => (m - old[i]) / this.sigma), z = D.map((d, j) => { let s = 0; for (let i = 0; i < n; i++) s += B[i][j] * y[i]; return s / d; });
    const a = Math.sqrt(cs * (2 - cs) * me); this.ps = this.ps.map((p, i) => { let s = 0; for (let j = 0; j < n; j++) s += B[i][j] * z[j]; return (1 - cs) * p + a * s; });
    const len = Math.hypot(...this.ps), hs = len / Math.sqrt(1 - (1 - cs) ** (2 * this.gen)) / this.chi < 1.4 + 2 / (n + 1) ? 1 : 0, b = hs * Math.sqrt(cc * (2 - cc) * me); this.pc = this.pc.map((p, i) => (1 - cc) * p + b * y[i]);
    const Y = Array.from({ length: mu }, (_, k) => tries[order[k]].map((v, i) => (v - old[i]) / this.sigma)), C = this.C, keep = 1 - c1 - cm + (1 - hs) * c1 * cc * (2 - cc);
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = 0; for (let k = 0; k < mu; k++) s += w[k] * Y[k][i] * Y[k][j]; C[i][j] = C[j][i] = keep * C[i][j] + c1 * this.pc[i] * this.pc[j] + cm * s; }
    this.sigma = Math.min(1.5, this.sigma * Math.exp((cs / this.damps) * (len / this.chi - 1)));
    if (++this.stale >= Math.max(1, Math.floor(1 / ((c1 + cm) * n * 10)))) { this.stale = 0; const e = eigen(C); this.B = e.vectors; this.D = e.values.map(v => Math.sqrt(Math.max(1e-12, v))); }
  }
}
const eye = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j)));
/** Jacobi rotations. Slow for big matrices, and ours is 24 across. */
export function eigen(M) {
  const n = M.length, A = M.map(r => r.slice()), V = eye(n);
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) off += A[i][j] ** 2; if (off < 1e-18) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) { if (Math.abs(A[p][q]) < 1e-15) continue; const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c; for (let k = 0; k < n; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b; } for (let k = 0; k < n; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b; } for (let k = 0; k < n; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; } }
  }
  return { values: A.map((r, i) => r[i]), vectors: V };
}
