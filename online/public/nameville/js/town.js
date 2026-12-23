// Turns a layout into meshes. Everything that never moves is baked into two
// geometries (painted things, glowing things), so a town is a handful of draw calls.
import * as THREE from '../vendor/three.module.min.js';
import { glyph } from './letters.js';
import { layout, ground, R, FLOOR, TRACK } from './layout.js';

const PAINT = ['#c43a2e', '#eba036', '#37979a', '#f3e4bd', '#5a8ad0', '#b0527a', '#7fae62', '#e5744f'];
const ROOF = ['#39415f', '#7d2c27', '#2d5a4c', '#5a4636'];
const SNOW = '#f4f8ff', TRIM = '#fff6e2', DARK = '#33261f', BRASS = '#e2b04a';
const col = c => new THREE.Color(c);

class Bake {
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(geo, m, color, smooth) {
    let g = geo.index && !smooth ? geo.toNonIndexed() : geo;
    if (!smooth) { g.computeVertexNormals(); }
    if (g.index) g = g.toNonIndexed();
    if (m) { if (g === geo) g = g.clone(); g.applyMatrix4(m); }
    const c = color.isColor ? color : col(color), P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) { this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(c.r, c.g, c.b); }
  }
  mesh(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return new THREE.Mesh(g, material);
  }
}

const M = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const shapeOf = (pts, holes = []) => { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); s.holes = holes.map(h => new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1])))); return s; };
const extrude = (shape, depth, bevel = 0) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 1 }); g.translate(0, 0, -depth / 2); return g; };

function driftShape(run) {
  // a blanket of snow, thick in the middle, rounded off at both ends
  const len = [0]; for (let i = 1; i < run.length; i++) len.push(len[i - 1] + Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]));
  const total = len[len.length - 1], pts = [];
  for (let i = 1; i < run.length; i++) { const k = Math.max(1, Math.round((len[i] - len[i - 1]) / 0.22)); for (let j = i === 1 ? 0 : 1; j <= k; j++) pts.push([run[i - 1][0] + ((run[i][0] - run[i - 1][0]) * j) / k, run[i - 1][1] + ((run[i][1] - run[i - 1][1]) * j) / k, len[i - 1] + ((len[i] - len[i - 1]) * j) / k]); }
  const top = pts.map(([x, y, l], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d; if (ny < 0) { nx = -nx; ny = -ny; }
    const e = Math.max(0, Math.min(1, Math.min(l, total - l) / 0.3)), t = (0.17 + 0.13 * ny) * Math.sqrt(1 - (1 - e) * (1 - e)) + 0.02 * Math.sin(l * 5);
    return [x + nx * t, y + ny * t + 0.02];
  });
  return shapeOf([...pts.map(p => [p[0], p[1] - 0.05]), ...top.reverse()]);
}

const starShape = (r, k = 0.45) => shapeOf(Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * k : r; return [Math.cos(a) * q, Math.sin(a) * q]; }));

function top(kind, x, y, k, z, m, solid, glow, extra, roof, wall, depth) {
  const at = (...a) => m.clone().multiply(M(...a));
  if (kind === 'spire') {
    const w = 1.62, h = 1.15 * k;
    const cone = new THREE.ConeGeometry(w * 0.72, h, 4, 1); cone.rotateY(Math.PI / 4);
    solid.add(cone, at(x, y + h / 2, 0, 0, 0, 0, 1, 1, depth / w), roof);
    const cap = new THREE.ConeGeometry(w * 0.43, h * 0.56, 4, 1); cap.rotateY(Math.PI / 4);
    solid.add(cap, at(x, y + h * 0.75, 0, 0, 0, 0, 1, 1, depth / w), SNOW);
    solid.add(new THREE.SphereGeometry(0.1, 8, 6), at(x, y + h + 0.08, 0), BRASS, true);
  } else if (kind === 'chimney') {
    solid.add(box(0.52, 0.95, 0.52), at(x, y + 0.42, z * 0.25), '#8d4a3a');
    solid.add(box(0.66, 0.16, 0.66), at(x, y + 0.92, z * 0.25), '#6d372b');
    solid.add(new THREE.SphereGeometry(0.33, 10, 5, 0, 7, 0, 1.6), at(x, y + 0.98, z * 0.25, 0, 0, 0, 1, 0.55, 1), SNOW, true);
    extra.smoke.push(new THREE.Vector3(x, y + 1.15, z * 0.25).applyMatrix4(m));
  } else if (kind === 'flag') {
    solid.add(new THREE.CylinderGeometry(0.04, 0.05, 1.7, 6), at(x, y + 0.85, 0), TRIM);
    solid.add(extrude(shapeOf([[0, 0], [0.95, 0.12], [0.75, 0.32], [0.95, 0.54], [0, 0.6]]), 0.04), at(x + 0.03, y + 1.02, 0), '#d5402f');
  } else if (kind === 'dome') {
    solid.add(new THREE.CylinderGeometry(0.62 * k, 0.68 * k, 0.35, 12), at(x, y + 0.22, 0), TRIM);
    solid.add(new THREE.SphereGeometry(0.66 * k, 14, 8, 0, 7, 0, Math.PI / 2), at(x, y + 0.38, 0), '#3f8f80', true);
    solid.add(new THREE.SphereGeometry(0.69 * k, 14, 5, 0, 7, 0, Math.PI / 4.2), at(x, y + 0.39, 0), SNOW, true);
    solid.add(new THREE.CylinderGeometry(0.03, 0.05, 0.5, 6), at(x, y + 0.7 * k + 0.6, 0), BRASS);
  } else if (kind === 'cross') { // a weathervane
    solid.add(new THREE.CylinderGeometry(0.035, 0.05, 1, 6), at(x, y + 0.5, 0), DARK);
    solid.add(box(0.8, 0.06, 0.05), at(x, y + 0.72, 0), BRASS);
    solid.add(extrude(shapeOf([[0.38, -0.16], [0.7, 0], [0.38, 0.16]]), 0.05), at(x, y + 0.72, 0), BRASS);
    solid.add(extrude(shapeOf([[-0.55, -0.15], [-0.3, 0], [-0.55, 0.15]]), 0.05), at(x, y + 0.72, 0), BRASS);
  } else if (kind === 'battlement') {
    for (const o of [-0.5, 0, 0.5]) for (const zz of [-1, 1]) { solid.add(box(0.3, 0.42, 0.26), at(x + o, y + 0.2, zz * (z - 0.1)), wall); solid.add(box(0.36, 0.12, 0.32), at(x + o, y + 0.45, zz * (z - 0.1)), SNOW); }
  } else if (kind === 'star') {
    solid.add(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 5), at(x, y - 0.8, 0), DARK);
    glow.add(extrude(starShape(0.52 * k), 0.16), at(x, y, 0), col('#ffd46a').multiplyScalar(2.2));
    extra.halos.push({ p: new THREE.Vector3(x, y, 0.2).applyMatrix4(m), s: 2.2, c: '#ffc552' });
  } else if (kind === 'lighthouse') {
    solid.add(new THREE.CylinderGeometry(1, 0.92, 0.22, 14), at(x, y + 0.1, 0), DARK);
    glow.add(new THREE.CylinderGeometry(0.45, 0.45, 0.72, 12), at(x, y + 0.56, 0), col('#ffe9a8').multiplyScalar(2.6));
    solid.add(new THREE.ConeGeometry(0.72, 0.8, 14), at(x, y + 1.3, 0), '#b8362b');
    solid.add(new THREE.ConeGeometry(0.44, 0.5, 14), at(x, y + 1.48, 0), SNOW);
    for (const yy of [1.35, 3.6]) solid.add(box(2, 0.8, 1), at(x, yy, 0, 0, 0, 0, 0.97 - yy * 0.035, 1, depth + 0.1), TRIM);
    extra.beam = new THREE.Vector3(x, y + 0.56, 0).applyMatrix4(m);
    extra.halos.push({ p: extra.beam, s: 3.4, c: '#ffe29a' });
  } else if (kind === 'mill') {
    extra.mills.push({ p: new THREE.Vector3(x, y, z + 0.32).applyMatrix4(m), m });
    solid.add(new THREE.CylinderGeometry(0.16, 0.16, 0.5, 10), at(x, y, z + 0.18, Math.PI / 2), DARK);
  }
}

const glassMat = () => new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true });

export function buildTown(text) {
  const plan = layout(text);
  const { rnd } = plan;
  const root = new THREE.Group();
  const solid = new Bake(), glow = new Bake();
  const extra = { smoke: [], halos: [], mills: [], beam: null, clocks: [] };

  // land: a mound of snow that follows the glass down behind the base
  const prof = [];
  for (let d = 0; d <= 9.2; d += 0.4) prof.push(new THREE.Vector2(Math.max(0.001, d), FLOOR + ground(d, 0)));
  for (let a = 0.52; a < 1.05; a += 0.08) prof.push(new THREE.Vector2(Math.cos(a) * (R + 0.1), -Math.sin(a) * (R + 0.1)));
  const land = new THREE.LatheGeometry(prof.reverse(), 72);
  solid.add(land, null, SNOW, true);
  for (const t of plan.terraces) {
    const h = t.y - FLOOR, pts = [];
    for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push(new THREE.Vector2(1 + 0.22 * (1 - u) ** 2 - 0.12 * u ** 3, u * h - 0.1 * (1 - u))); }
    pts.push(new THREE.Vector2(0.001, h + 0.02));
    solid.add(new THREE.LatheGeometry(pts, 44), M(0, FLOOR, t.z - 0.15, 0, 0, 0, t.w / 2, 1, t.d / 2 + 0.25), SNOW, true);
  }

  // the letters
  let last = -1;
  const start = Math.floor(rnd() * PAINT.length);
  plan.letters.forEach((l, i) => {
    const g = glyph(l.ch);
    let k = (start + i * 3 + Math.floor(l.tint * 2)) % PAINT.length; if (k === last) k = (k + 1) % PAINT.length; last = k;
    const wall = l.ch === 'I' ? '#c23a2d' : PAINT[k], roof = ROOF[Math.floor(l.lit * ROOF.length)];
    const depth = l.depth / l.s, zf = depth / 2;
    const m = M(l.x, l.y, l.z, 0, l.turn, 0, l.s, l.s * l.tall, l.s).multiply(M(-g.width / 2, 0, 0));
    solid.add(extrude(shapeOf(g.outline, g.holes), depth - 0.12, 0.06), m, wall);
    const dark = col(wall).multiplyScalar(0.62);
    solid.add(box(1, 0.16, 1), m.clone().multiply(M(g.width / 2, 0.04, 0, 0, 0, 0, Math.max(0.6, footprint(g)), 1, depth + 0.12)), dark);
    for (const d of g.drifts) solid.add(extrude(driftShape(d), depth + 0.16, 0.05), m, SNOW);
    // openings glow, crossed by glazing bars
    g.holes.forEach(h => {
      if (g.clock) return;
      glow.add(extrude(shapeOf(h), 0.08), m, col('#ffb648').multiplyScalar(1.25));
      const xs = h.map(p => p[0]), ys = h.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      solid.add(box(0.09, y1 - y0, 0.2), m.clone().multiply(M((x0 + x1) / 2, (y0 + y1) / 2, 0)), DARK);
      for (let y = y0 + 0.75; y < y1 - 0.3; y += 0.75) solid.add(box(x1 - x0, 0.08, 0.2), m.clone().multiply(M((x0 + x1) / 2, y, 0)), DARK);
    });
    if (g.clock) {
      const [cx, cy, cr] = g.clock;
      glow.add(extrude(shapeOf(g.holes[0]), 0.08), m, col('#ffcf7d').multiplyScalar(1.15));
      const face = new THREE.CylinderGeometry(cr, cr, 0.12, 28); face.rotateX(Math.PI / 2);
      for (const s of [1, -1]) {
        glow.add(face, m.clone().multiply(M(cx, cy, s * (zf - 0.2))), col('#fff0cf').multiplyScalar(1.15));
        for (let q = 0; q < 12; q++) { const a = (q * Math.PI) / 6; solid.add(box(0.07, q % 3 ? 0.14 : 0.24, 0.05), m.clone().multiply(M(cx + Math.sin(a) * (cr - 0.16), cy + Math.cos(a) * (cr - 0.16), s * (zf - 0.12), 0, 0, -a)), DARK); }
        extra.clocks.push({ m: m.clone().multiply(M(cx, cy, s * (zf - 0.08), 0, s < 0 ? Math.PI : 0, 0)), r: cr });
      }
    }
    // windows, front and back; some people are out
    for (const [x, y] of g.windows) {
      const on = rnd() > 0.24, warm = 0.75 + rnd() * 0.75, tone = rnd() < 0.12 ? '#ff9a5a' : '#ffc25a';
      for (const s of [1, -1]) {
        const at = (dx, dy, dz) => m.clone().multiply(M(x + dx, y + dy, s * (zf + dz)));
        solid.add(box(0.62, 0.84, 0.08), at(0, 0, 0.01), TRIM);
        if (on) glow.add(box(0.46, 0.68, 0.06), at(0, 0, 0.045), col(tone).multiplyScalar(warm * 1.45)); else solid.add(box(0.46, 0.68, 0.06), at(0, 0, 0.045), '#2a3a60');
        solid.add(box(0.05, 0.68, 0.05), at(0, 0, 0.075), TRIM); solid.add(box(0.46, 0.05, 0.05), at(0, 0.04, 0.075), TRIM);
        solid.add(box(0.74, 0.1, 0.2), at(0, -0.45, 0.06), SNOW);
      }
    }
    if (g.door) {
      const [x] = g.door;
      for (const s of [1, -1]) {
        const at = (dx, y, dz) => m.clone().multiply(M(x + dx, y, s * (zf + dz)));
        solid.add(box(0.86, 1.32, 0.1), at(0, 0.62, 0.02), TRIM); solid.add(box(0.64, 1.14, 0.08), at(0, 0.56, 0.06), k % 2 ? '#22574f' : '#8c2a22');
        glow.add(box(0.36, 0.26, 0.06), at(0, 0.9, 0.085), col('#ffc25a').multiplyScalar(1.7));
        solid.add(box(1.08, 0.14, 0.5), at(0, 1.36, 0.2), SNOW);
        solid.add(new THREE.TorusGeometry(0.13, 0.05, 6, 12), at(0, 0.5, 0.12), '#2f7a48', true);
      }
    }
    for (const [kind, x, y, k2] of g.tops) top(kind, x, y, k2, zf, m, solid, glow, extra, roof, wall, depth);
  });

  // pines
  plan.trees.forEach((t, i) => {
    const m = M(t.x, t.y - 0.05, t.z, 0, i, 0, t.size), green = ['#1f5a48', '#27694f', '#1b4d45'][i % 3];
    solid.add(new THREE.CylinderGeometry(0.12, 0.16, 0.5, 6), m.clone().multiply(M(0, 0.2, 0)), '#5b3d2c');
    for (let k = 0; k < 3; k++) {
      const r = 0.82 - k * 0.2, h = 1.05 - k * 0.1, y = 0.85 + k * 0.62;
      solid.add(new THREE.ConeGeometry(r, h, 8), m.clone().multiply(M(0, y, 0, 0, k, 0)), green);
      solid.add(new THREE.ConeGeometry(r * 0.72, h * 0.62, 8), m.clone().multiply(M(0, y + h * 0.24, 0, 0, k, 0)), SNOW);
    }
  });
  // lamps, with a ring of light on the snow
  for (const l of plan.lamps) {
    solid.add(new THREE.CylinderGeometry(0.05, 0.08, 1.9, 8), M(l.x, l.y + 0.95, l.z), DARK);
    solid.add(new THREE.ConeGeometry(0.28, 0.24, 6), M(l.x, l.y + 2.28, l.z), DARK);
    glow.add(new THREE.CylinderGeometry(0.17, 0.12, 0.32, 6), M(l.x, l.y + 2.02, l.z), col('#ffdf95').multiplyScalar(2.6));
    extra.halos.push({ p: new THREE.Vector3(l.x, l.y + 2.02, l.z), s: 2.4, c: '#ffc766' });
  }
  // a snowman, watching the trains
  {
    const x = 3.7, z = 5.75, m = M(x, FLOOR, z, 0, -0.35, 0, 0.95);
    const s = (y, r, c = SNOW) => solid.add(new THREE.SphereGeometry(r, 14, 10), m.clone().multiply(M(0, y, 0)), c, true);
    s(0.38, 0.5); s(1.02, 0.36); s(1.5, 0.26);
    solid.add(new THREE.ConeGeometry(0.06, 0.34, 6), m.clone().multiply(M(0, 1.5, 0.38, Math.PI / 2)), '#ee7d2b');
    for (const e of [-0.1, 0.1]) solid.add(new THREE.SphereGeometry(0.035, 6, 5), m.clone().multiply(M(e, 1.58, 0.23)), '#111');
    solid.add(new THREE.TorusGeometry(0.27, 0.075, 6, 16), m.clone().multiply(M(0, 1.27, 0, Math.PI / 2)), '#c8352b', true);
    solid.add(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 12), m.clone().multiply(M(0, 1.86, 0)), DARK); solid.add(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 14), m.clone().multiply(M(0, 1.71, 0)), DARK);
  }
  // railway
  for (const r of [TRACK - 0.24, TRACK + 0.24]) solid.add(new THREE.TorusGeometry(r, 0.035, 5, 128), M(0, FLOOR + ground(TRACK, 0) + 0.1, 0, Math.PI / 2), '#4b4f63', true);
  for (let i = 0; i < 84; i++) { const a = (i / 84) * Math.PI * 2; solid.add(box(0.72, 0.06, 0.15), M(Math.sin(a) * TRACK, FLOOR + ground(TRACK, 0) + 0.04, Math.cos(a) * TRACK, 0, a + Math.PI / 2, 0), '#6b4b39'); }

  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  const walls = solid.mesh(paint); walls.castShadow = walls.receiveShadow = true; root.add(walls);
  const lights = glow.mesh(glassMat()); root.add(lights);

  const parts = movingParts(extra, paint);
  root.add(...parts.objects);
  return { root, plan, extra, paint, lights, ...parts };
}

const footprint = g => { const p = g.outline.filter(q => q[1] < 0.05).map(q => q[0]); return p.length ? Math.max(...p) - Math.min(...p) + 0.1 : 0.6; };

function movingParts(extra, paint) {
  const objects = [];
  const own = b => { const m = b.mesh(paint); m.castShadow = false; m.receiveShadow = true; return m; };
  // windmill sails
  const mills = extra.mills.map(w => {
    const b = new Bake();
    for (let i = 0; i < 4; i++) { const r = M(0, 0, 0, 0, 0, (i * Math.PI) / 2); b.add(box(0.12, 2.5, 0.08), r.clone().multiply(M(0, 1.25, 0)), DARK); b.add(box(0.55, 1.7, 0.05), r.clone().multiply(M(0.28, 1.6, 0.02)), TRIM); }
    b.add(new THREE.SphereGeometry(0.22, 10, 8), null, BRASS, true);
    const mesh = own(b), g = new THREE.Group(); g.add(mesh); w.m.decompose(g.position, g.quaternion, g.scale); g.position.copy(w.p); objects.push(g); return mesh;
  });
  // clock hands tell the viewer's own time
  const hands = extra.clocks.map(c => {
    const g = new THREE.Group(); c.m.decompose(g.position, g.quaternion, g.scale);
    const hand = (len, w) => { const h = new THREE.Mesh(box(w, len, 0.05).translate(0, len / 2 - 0.08, 0), new THREE.MeshBasicMaterial({ color: DARK })); g.add(h); return h; };
    const h = hand(c.r * 0.55, 0.13), m = hand(c.r * 0.82, 0.08); objects.push(g); return { h, m };
  });
  // the 5:15
  const train = [];
  const car = (len, fn) => { const b = new Bake(); fn(b); for (const x of [-len * 0.3, len * 0.3]) for (const z of [-0.26, 0.26]) { const w = new THREE.CylinderGeometry(0.15, 0.15, 0.08, 10); w.rotateX(Math.PI / 2); b.add(w, M(x, 0.15, z), DARK); } const m = own(b); objects.push(m); train.push({ mesh: m, len }); return m; };
  car(1.5, b => {
    const boiler = new THREE.CylinderGeometry(0.29, 0.29, 0.95, 14); boiler.rotateZ(Math.PI / 2);
    b.add(boiler, M(0.22, 0.56, 0), '#b8362b'); b.add(box(1.4, 0.14, 0.56), M(0, 0.24, 0), DARK); b.add(box(0.5, 0.82, 0.62), M(-0.46, 0.68, 0), '#22574f'); b.add(box(0.64, 0.1, 0.74), M(-0.46, 1.13, 0), SNOW);
    b.add(new THREE.CylinderGeometry(0.13, 0.08, 0.36, 10), M(0.5, 0.95, 0), DARK); b.add(new THREE.SphereGeometry(0.13, 10, 6), M(0.12, 0.86, 0), BRASS, true); b.add(box(0.14, 0.2, 0.5), M(0.78, 0.2, 0), BRASS);
  });
  for (const [c, load] of [['#e0962f', 1], ['#2f7d80', 2], ['#efe0b9', 0]]) car(1.12, b => {
    b.add(box(1, 0.12, 0.54), M(0, 0.24, 0), DARK); b.add(box(1, load ? 0.34 : 0.62, 0.56), M(0, load ? 0.46 : 0.6, 0), c);
    if (!load) { b.add(box(1.12, 0.1, 0.68), M(0, 0.95, 0), SNOW); return; }
    const gifts = load === 1 ? [['#c8352b', '#ffe08a', -0.25, 0.36], ['#3c62a8', '#fff', 0.22, 0.42]] : [['#efe0b9', '#c8352b', -0.2, 0.44], ['#8a3f5c', '#ffe08a', 0.27, 0.32]];
    for (const [g, r, x, s] of gifts) { b.add(box(s, s, s), M(x, 0.6 + s / 2, 0), g); b.add(box(s * 1.03, s * 1.03, 0.08), M(x, 0.6 + s / 2, 0), r); b.add(box(0.08, s * 1.03, s * 1.03), M(x, 0.6 + s / 2, 0), r); }
  });
  const lampGlow = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe9a8').multiplyScalar(3) })); lampGlow.position.set(0.74, 0.62, 0); train[0].mesh.add(lampGlow);
  return { objects, mills, hands, train };
}

// the highest thing under each point, so snow can settle on roofs
export function skyline(plan, N = 128) {
  const f = new Float32Array(N * N), cell = (2 * R) / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) f[j * N + i] = FLOOR + ground(-R + (i + 0.5) * cell, -R + (j + 0.5) * cell);
  for (const t of plan.terraces) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -R + (i + 0.5) * cell, z = -R + (j + 0.5) * cell; if ((x / (t.w / 2)) ** 2 + ((z - t.z) / (t.d / 2)) ** 2 < 1) f[j * N + i] = Math.max(f[j * N + i], t.y); }
  for (const l of plan.letters) {
    const g = glyph(l.ch), w = g.width * l.s;
    for (let i = Math.max(0, Math.floor((l.x - w / 2 + R) / cell)); i <= Math.min(N - 1, (l.x + w / 2 + R) / cell); i++) {
      const gx = (-R + (i + 0.5) * cell - l.x) / l.s + g.width / 2; let y = 0;
      g.outline.forEach((a, q) => { const b = g.outline[(q + 1) % g.outline.length]; if ((a[0] - gx) * (b[0] - gx) <= 0 && a[0] !== b[0]) y = Math.max(y, a[1] + ((b[1] - a[1]) * (gx - a[0])) / (b[0] - a[0])); });
      for (let j = Math.max(0, Math.floor((l.z - l.depth / 2 + R) / cell)); j <= Math.min(N - 1, (l.z + l.depth / 2 + R) / cell); j++) f[j * N + i] = Math.max(f[j * N + i], l.y + (y + 0.25) * l.s * l.tall);
    }
  }
  return (x, z) => { const i = Math.floor((x + R) / cell), j = Math.floor((z + R) / cell); return i < 0 || j < 0 || i >= N || j >= N ? FLOOR - 2 : f[j * N + i]; };
}
