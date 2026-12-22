// Two passes. First the world inside is drawn to a texture. Then the outside:
// wrapping paper, base, and a glass ball whose shader looks that texture up with
// bent coordinates, so the scene stretches and splits into colour near the rim.
import * as THREE from '../vendor/three.module.min.js';
import { buildTown, skyline } from './town.js';
import { Snow } from './snow.js';
import { R, FLOOR, TRACK, ground } from './layout.js';

export const PAPERS = [
  { name: 'Red', paper: '#b3202c', base: '#123d33', ink: '#fff1d8' },
  { name: 'Green', paper: '#17654f', base: '#7d1c22', ink: '#fff1d8' },
  { name: 'Blue', paper: '#2a5fb0', base: '#4a2433', ink: '#fff6e6' },
  { name: 'Gold', paper: '#e2a233', base: '#7d1c22', ink: '#3a1512' },
  { name: 'Pink', paper: '#ee9aa8', base: '#8c2733', ink: '#4d1020' },
];
const SKY = {
  night: { top: '#0b1b45', mid: '#1f3f7c', low: '#5f86c0', sun: '#c4d8ff', sunI: 1.55, hemi: ['#9db8ee', '#4f5f92', 1.0], lamp: 15 },
  day: { top: '#2f78c4', mid: '#6db0e4', low: '#cfe6f4', sun: '#ffe6bd', sunI: 2.3, hemi: ['#cfe6ff', '#8f9fc4', 0.95], lamp: 0 },
};

export class Globe {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.12;
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.shadowMap.autoUpdate = false;
    this.cam = new THREE.PerspectiveCamera(26, 1, 10, 200);
    this.inner = new THREE.Scene(); this.outer = new THREE.Scene();
    this.world = new THREE.Group(); this.inner.add(this.world);
    this.shell = new THREE.Group(); this.outer.add(this.shell);
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.yaw = 0; this.yawV = 0; this.off = { x: 0, y: 0, vx: 0, vy: 0, tilt: 0, tv: 0 }; this.t = 0;
    this.#sky(); this.#shell(); this.mode = 'night'; this.paper = 0;
    this.puffs = [];
  }

  // ------------------------------------------------------------ inside
  #sky() {
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() }, night: { value: 1 } },
      vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 p; uniform vec3 top, mid, low; uniform float night;
        float h(vec2 v){ return fract(sin(dot(v, vec2(12.9898,78.233)))*43758.5453); }
        void main(){ vec3 d = normalize(p); float y = d.y; vec3 c = mix(low, mid, smoothstep(-.32,.12,y)); c = mix(c, top, smoothstep(.05,.75,y));
          vec2 g = vec2(atan(d.x,d.z)*26., d.y*34.); vec2 i = floor(g); vec2 f = fract(g)-.5; float s = step(.86,h(i)) * smoothstep(.16,.0,length(f-(vec2(h(i+3.),h(i+7.))-.5)*.6)); c += night * s * smoothstep(-.02,.4,y) * .9;
          gl_FragColor = vec4(c,1.); }` });
    this.inner.add(new THREE.Mesh(new THREE.SphereGeometry(60, 32, 24), this.skyMat));
    this.sun = new THREE.DirectionalLight('#fff', 2); this.sun.position.set(-9, 16, 13); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048); Object.assign(this.sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 4, far: 42 }); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03; this.sun.shadow.radius = 3;
    this.hemi = new THREE.HemisphereLight('#fff', '#888', 1); this.world.add(this.sun, this.sun.target, this.hemi);
    this.lampLights = [0, 1].map(() => { const l = new THREE.PointLight('#ffb65a', 20, 9, 1.7); this.world.add(l); return l; });
    this.hearth = new THREE.PointLight('#ff9d45', 10, 14, 1.5); this.world.add(this.hearth);
    const tex = dot();
    this.haloTex = tex;
    this.snowGeo = new THREE.BufferGeometry();
    this.snowMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { scale: { value: 1 }, tint: { value: new THREE.Color('#ffffff') } },
      vertexShader: 'attribute float size; uniform float scale; varying float a; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * m; gl_PointSize = max(1.5, size * scale / -m.z); a = min(1., size * scale / -m.z / 1.5); }',
      fragmentShader: 'uniform vec3 tint; varying float a; void main(){ float d = length(gl_PointCoord-.5); gl_FragColor = vec4(tint, smoothstep(.5,.28,d) * .95 * a); }' });
    this.flakes = new THREE.Points(this.snowGeo, this.snowMat); this.flakes.frustumCulled = false; this.world.add(this.flakes);
  }

  setTown(text) {
    if (this.town) { this.world.remove(this.town.root); this.town.root.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); }
    const t = this.town = buildTown(text);
    this.world.add(t.root);
    t.halos = [];
    for (const h of t.extra.halos) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.haloTex, color: h.c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5 })); s.position.copy(h.p); s.scale.setScalar(h.s); t.root.add(s); t.halos.push(s); }
    t.plan.lamps.forEach((l, i) => this.lampLights[i].position.set(l.x, l.y + 2, l.z + 0.4));
    const row = t.plan.letters.filter(l => l.row === 0); this.hearth.position.set(0, FLOOR + 1, (row[0]?.z ?? 0) + 2.6);
    if (t.extra.beam) {
      const g = new THREE.ConeGeometry(1.1, 11, 20, 1, true); g.translate(0, -5.5, 0); g.rotateZ(Math.PI / 2);
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 1 } }, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: 'varying vec3 p; uniform float k; void main(){ float d = abs(p.x)/11.; gl_FragColor = vec4(vec3(1.,.86,.55) * k * .32 * pow(1.-d, 1.6), 1.); }' });
      t.beam = new THREE.Group(); t.beam.add(new THREE.Mesh(g, m)); t.beam.position.copy(t.extra.beam); t.root.add(t.beam); t.beamMat = m;
    }
    t.smoke = t.extra.smoke.slice(0, 9).flatMap((p, i) => [0, 1, 2, 3].map(k => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.haloTex, color: '#dfe6f5', transparent: true, depthWrite: false, opacity: 0 })); t.root.add(s); return { s, p, k: k / 4 + i * 0.13 }; }));
    t.steam = Array.from({ length: 12 }, (_, k) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.haloTex, color: '#ffffff', transparent: true, depthWrite: false, opacity: 0 })); t.root.add(s); return { s, a: 0, k: k / 12, y: 0 }; });
    if (!this.snow) { this.snow = new Snow(innerWidth < 700 ? 2600 : 4200, skyline(t.plan)); this.snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snow.pos, 3)); this.snowGeo.setAttribute('size', new THREE.BufferAttribute(this.snow.size, 1)); } else this.snow.height = skyline(t.plan);
    this.setMode(this.mode); this.r.shadowMap.needsUpdate = true;
    this.plaque(text, t.plan);
  }

  setMode(mode) {
    this.mode = mode; const s = SKY[mode], night = mode === 'night';
    this.skyMat.uniforms.top.value.set(s.top); this.skyMat.uniforms.mid.value.set(s.mid); this.skyMat.uniforms.low.value.set(s.low); this.skyMat.uniforms.night.value = +night;
    this.sun.color.set(s.sun); this.sun.intensity = s.sunI; this.hemi.color.set(s.hemi[0]); this.hemi.groundColor.set(s.hemi[1]); this.hemi.intensity = s.hemi[2];
    this.lampLights.forEach(l => { l.intensity = s.lamp; }); this.hearth.intensity = s.lamp * 0.22;
    if (this.town) { this.town.lights.material.color.setScalar(night ? 1 : 0.62); this.town.halos.forEach(h => { h.material.opacity = night ? 0.5 : 0.12; }); if (this.town.beamMat) this.town.beamMat.uniforms.k.value = night ? 1 : 0.15; }
    this.glass.uniforms.night.value = +night;
  }

  // ------------------------------------------------------------ outside
  #shell() {
    const res = { value: new THREE.Vector2(1, 1) };
    this.back = new THREE.ShaderMaterial({ depthWrite: false, depthTest: false, toneMapped: false,
      uniforms: { res, paper: { value: new THREE.Color() }, foot: { value: new THREE.Vector3() }, glow: { value: new THREE.Vector3() } },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 1., 1.); }',
      fragmentShader: `uniform vec2 res; uniform vec3 paper, foot, glow;
        float flake(vec2 p, float r){ float d = length(p), a = atan(p.y,p.x); a = abs(mod(a + .5235988, 1.0471976) - .5235988); vec2 q = d * vec2(cos(a), sin(a)); float arm = step(q.y, r*.085) * step(q.x, r);
          vec2 b = q - vec2(r*.56,0.); float br = step(abs(b.y - abs(b.x)*1.1), r*.1) * step(0., b.x) * step(b.x, r*.24); vec2 e = q - vec2(r*.3,0.); br = max(br, step(abs(e.y - abs(e.x)*1.1), r*.1) * step(0., e.x) * step(e.x, r*.2)); return max(arm, br); }
        void main(){ vec2 p = gl_FragCoord.xy; float u = min(res.x, res.y) / 9.; vec2 g = p / u; float row = floor(g.y); g.x += mod(row,2.)*.5; vec2 c = fract(g)-.5; float big = mod(floor(g.x)+row,2.); 
          vec3 col = paper; float w = big > .5 ? flake(c, .27) : flake(c, .15); vec2 v = (p - res*.5)/res.y;
          col = mix(col, paper*1.28 + .015, w * .55); col *= 1.1 - .5*dot(v,v);
          vec2 s = (p - foot.xy) / vec2(foot.z*1.25, foot.z*.2); float sh = exp(-dot(s,s)*1.1); col *= 1. - .62*sh;
          vec2 q = (p - glow.xy) / glow.z; col += vec3(1.,.62,.3) * paper * .55 * exp(-dot(q,q)*1.4);
          gl_FragColor = vec4(col, 1.);
          #include <colorspace_fragment>
        }` });
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.back); bg.frustumCulled = false; bg.renderOrder = -10; this.outer.add(bg);

    // turned base
    const pts = [[0, -11.6], [7.7, -11.6], [8.05, -11.35], [8.05, -10.9], [7.6, -10.6], [7.35, -10.3], [7.2, -8.9], [7.35, -8.5], [7.75, -8.3], [7.75, -7.95], [7.35, -7.7], [7.1, -7.25], [7.25, -7.0], [7.15, -6.75], [6.6, -6.9]].map(p => new THREE.Vector2(...p));
    this.baseMat = new THREE.MeshPhysicalMaterial({ color: '#123d33', roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.18 });
    this.shell.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 96), this.baseMat));
    const brass = this.brass = new THREE.MeshStandardMaterial({ color: '#e0ab45', roughness: 0.28, metalness: 0.95 });
    for (const [r, y, k] of [[7.3, -7.02, 0.17], [7.62, -10.62, 0.1]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, k, 10, 120), brass); t.rotation.x = Math.PI / 2; t.position.y = y; this.shell.add(t); }
    // plaque
    this.plaqueCv = document.createElement('canvas'); this.plaqueCv.width = 2048; this.plaqueCv.height = 384;
    this.plaqueTex = new THREE.CanvasTexture(this.plaqueCv); this.plaqueTex.colorSpace = THREE.SRGBColorSpace; this.plaqueTex.anisotropy = 8;
    const arc = 1.32, pg = new THREE.CylinderGeometry(7.42, 7.42, 1.5, 48, 1, true, -arc / 2, arc);
    this.plate = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: this.plaqueTex, roughness: 0.36, metalness: 0.55 })); this.plate.position.y = -9.55; this.shell.add(this.plate);
    // a small studio for the varnish to reflect
    const env = new THREE.Scene(); env.background = new THREE.Color('#39191a');
    const soft = (x, y, z, w, h, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.93, 0.82).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
    soft(-12, 14, 12, 12, 9, 7); soft(14, 6, 8, 5, 14, 3); soft(0, -14, 12, 30, 4, 0.9);
    const pm = new THREE.PMREMGenerator(this.r); this.outer.environment = pm.fromScene(env, 0.04).texture; pm.dispose();
    const key = new THREE.DirectionalLight('#fff0dc', 1.6); key.position.set(-10, 14, 18); this.outer.add(key);

    this.glass = new THREE.ShaderMaterial({
      uniforms: { tex: { value: this.rt.texture }, res, paper: { value: new THREE.Color() }, night: { value: 1 }, bend: { value: 1 } },
      vertexShader: 'varying vec3 n, v, wn; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix * normal); wn = normal; v = -normalize(m.xyz); gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec3 n, v, wn; uniform sampler2D tex; uniform vec2 res; uniform vec3 paper; uniform float night, bend;
        vec3 look(vec2 uv, float b){ return textureLod(tex, clamp(uv, .001, .999), b).rgb; }
        float soft(vec3 r, vec3 d, vec2 s){ vec3 x = normalize(cross(vec3(0,1,0), d)), y = cross(d, x); float z = dot(r,d); vec2 p = vec2(dot(r,x), dot(r,y)) / max(z,.001); vec2 e = smoothstep(s, s*.82, abs(p)); float bars = smoothstep(.0,.035,abs(p.x)) * smoothstep(.0,.035,abs(p.y)); return z > 0. ? e.x*e.y*bars : 0.; }
        void main(){ vec3 N = normalize(n), V = normalize(v); float f = 1. - max(dot(N,V), 0.); vec2 uv = gl_FragCoord.xy / res;
          float k = pow(f, 3.2); vec2 dir = N.xy * vec2(res.y/res.x, 1.); vec2 o = dir * k * .2 * bend;     // bent light, mostly at the rim
          float ca = .012 * k + .0006;
          vec3 c = vec3(look(uv - o - dir*ca, 0.).r, look(uv - o, 0.).g, look(uv - o + dir*ca, 0.).b);
          vec3 b = look(uv - o, 3.) * .5 + look(uv - o, 4.5) * .35 + look(uv - o, 6.) * .3;                     // lamplight blooming in wet air
          c += max(b - .8, 0.) * (.2 + .6*night);
          vec3 r = reflect(-V, N);
          float rim = smoothstep(.55, 1., f);
          c = mix(c, paper * (.55 + .8*max(r.y*.5+.5, 0.)) + .04, rim * .72);
          c += vec3(1.,.97,.9) * (soft(r, normalize(vec3(-.62,.62,.62)), vec2(.36,.42)) * .5 + soft(r, normalize(vec3(.75,.1,.6)), vec2(.1,.5)) * .16);
          c += vec3(1.,.95,.88) * pow(f, 7.) * .75;
          c *= mix(.82, 1., smoothstep(1., .55, f));
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    this.shell.add(new THREE.Mesh(new THREE.SphereGeometry(R + 0.18, 96, 64), this.glass));
  }

  setPaper(i) { this.paper = i; const p = PAPERS[i]; this.back.uniforms.paper.value.set(p.paper); this.glass.uniforms.paper.value.set(p.paper); this.baseMat.color.set(p.base); }

  plaque(text, plan) {
    const c = this.plaqueCv, g = c.getContext('2d'), w = c.width, h = c.height;
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f3d08a'); gr.addColorStop(0.5, '#dca94c'); gr.addColorStop(1, '#c08a34'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#5b3a12'; g.lineWidth = 7; g.strokeRect(26, 26, w - 52, h - 52);
    g.fillStyle = '#4a2c0c'; for (const x of [66, w - 66]) { g.beginPath(); g.arc(x, h / 2, 15, 0, 7); g.fill(); }
    const name = text.trim().replace(/\s+/g, ' ').slice(0, 40) || 'Nobody yet', fam = '"Sansita Swashed", Georgia, serif';
    let s = 210; do { g.font = `700 ${s}px ${fam}`; s -= 6; } while (g.measureText(name).width > w - 260 && s > 50);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,240,205,.7)'; g.fillText(name, w / 2, 165 + 4); g.fillStyle = '#4a2c0c'; g.fillText(name, w / 2, 165);
    g.font = '700 78px "Sansita", Georgia, serif'; g.fillText('Population ' + plan.population, w / 2, 302);
    this.plaqueTex.needsUpdate = true;
  }

  // ------------------------------------------------------------ frame
  resize(w, h, shift = { x: 0, y: 0, zoom: 1 }) {
    this.w = w; this.h = h; this.shift = shift;
    const d = Math.min(devicePixelRatio || 1, w * h > 1.6e6 ? 1.5 : 2);
    this.r.setPixelRatio(d); this.r.setSize(w, h, false);
    const pw = Math.floor(w * d), ph = Math.floor(h * d);
    this.rt.setSize(pw, ph); this.back.uniforms.res.value.set(pw, ph);
    this.cam.aspect = w / h;
    const need = 26.5 / shift.zoom;                                         // world units that must fit in the smaller side
    const v = Math.tan((this.cam.fov * Math.PI) / 360), dist = Math.max(need / 2 / v, need / 2 / (v * this.cam.aspect) * 0.92);
    this.cam.position.set(0, dist * 0.15 - 0.6, dist); this.cam.lookAt(0, -1.35, 0); this.dist = dist;
    this.cam.setViewOffset(w, h, -shift.x, -shift.y, w, h); this.cam.updateProjectionMatrix();
    this.snowMat.uniforms.scale.value = (ph / (2 * v)) * 0.115;
  }

  frame(dt) {
    dt = Math.min(dt, 0.05); this.t += dt;
    const t = this.town, o = this.off, T = this.t;
    this.world.rotation.set(o.x * 0.02, this.yaw, -o.x * 0.05 + o.tilt); this.world.position.set(o.x, o.y, 0);
    this.shell.rotation.copy(this.world.rotation); this.shell.position.copy(this.world.position);
    // the train keeps its timetable
    let a = -T * 0.21; const y = FLOOR + ground(TRACK, 0) + 0.12;
    t.train.forEach((c, i) => { const q = a; c.mesh.position.set(Math.sin(q) * TRACK, y, Math.cos(q) * TRACK); c.mesh.rotation.y = q + Math.PI; a += (c.len + (t.train[i + 1]?.len || 0)) / 2 / TRACK + 0.022; });
    const front = -T * 0.21;
    for (const p of t.steam) { const life = (T * 0.55 + p.k) % 1; if (life < p.last || p.last === undefined) { p.a = front - 0.065; } p.last = life; p.s.position.set(Math.sin(p.a) * TRACK, y + 1.15 + life * 1.5, Math.cos(p.a) * TRACK); p.s.scale.setScalar(0.35 + life * 1.1); p.s.material.opacity = 0.75 * (1 - life) * Math.min(1, life * 8); }
    for (const p of t.smoke) { const life = (T * 0.16 + p.k) % 1; p.s.position.set(p.p.x + Math.sin(T * 0.7 + p.k * 9) * 0.12 * life + life * 0.35, p.p.y + life * 1.6, p.p.z); p.s.scale.setScalar(0.18 + life * 0.75); p.s.material.opacity = 0.42 * (1 - life) * Math.min(1, life * 6); }
    t.mills.forEach(m => { m.rotation.z = -T * 0.7; });
    if (t.beam) t.beam.rotation.y = T * 0.9;
    const now = new Date(), min = now.getMinutes() + now.getSeconds() / 60, hr = (now.getHours() % 12) + min / 60;
    t.hands.forEach(c => { c.h.rotation.z = (-hr / 12) * Math.PI * 2; c.m.rotation.z = (-min / 60) * Math.PI * 2; });
    this.snow.step(dt); this.snowGeo.attributes.position.needsUpdate = true;
    // where the base meets the table, in pixels, for the shadow and the glow
    const d = this.r.getPixelRatio(), px = v => { const q = v.project(this.cam); return [(q.x * 0.5 + 0.5) * this.w * d, (q.y * 0.5 + 0.5) * this.h * d]; };
    const foot = px(new THREE.Vector3(o.x * 0.6, -11.6, 0)), edge = px(new THREE.Vector3(o.x * 0.6 + 8, -11.6, 0)), mid = px(new THREE.Vector3(o.x, o.y, 0));
    this.back.uniforms.foot.value.set(foot[0], foot[1], edge[0] - foot[0]); this.back.uniforms.glow.value.set(mid[0], mid[1], (edge[0] - foot[0]) * 2.1);
    this.r.setRenderTarget(this.rt); this.r.render(this.inner, this.cam); this.r.setRenderTarget(null); this.r.render(this.outer, this.cam);
  }

  picture(size = 1600) {
    // a square portrait, whatever shape the window is
    const { w, h, shift } = this, pr = this.r.getPixelRatio();
    const keep = devicePixelRatio; this.resize(size / Math.min(keep, 2), size / Math.min(keep, 2), { x: 0, y: 0, zoom: 0.97 }); this.frame(0);
    const url = this.r.domElement.toDataURL('image/png'); this.resize(w, h, shift); void pr; return url;
  }
}

function dot() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
