// Everything here is synthesised: a freewheel, a crowd, a crash, a bell.
let ac, out, crowd, roll;
export const sound = {
  on: true,
  start() {
    try {
      ac ||= new (window.AudioContext || window.webkitAudioContext)();
      ac.resume();
      if (out) return;
      out = ac.createGain(); out.gain.value = this.on ? 0.5 : 0; out.connect(ac.destination);
      const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const loop = (type, f, q) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = ac.createGain(); g.gain.value = 0; s.connect(b).connect(g).connect(out); s.start(); return { g, b }; };
      crowd = loop('bandpass', 900, 0.8); roll = loop('lowpass', 260, 0.5);
      this.noise = buf;
    } catch { ac = null; }
  },
  toggle() { this.on = !this.on; if (out) out.gain.value = this.on ? 0.5 : 0; return this.on; },
  ride(speed, cheer) {
    if (!ac) return; const t = ac.currentTime;
    roll.g.gain.setTargetAtTime(Math.min(0.5, speed / 1100), t, 0.05); roll.b.frequency.setTargetAtTime(160 + speed * 0.5, t, 0.05);
    crowd.g.gain.setTargetAtTime(cheer * 0.32, t, 0.25); crowd.b.frequency.setTargetAtTime(700 + cheer * 700, t, 0.3);
  },
  quiet() { if (ac) for (const l of [crowd, roll]) l?.g.gain.setTargetAtTime(0, ac.currentTime, 0.2); },
  /** Nobody wants a cheering crowd from a tab they can't see. */
  hide(hidden) { if (ac) hidden ? ac.suspend() : ac.resume(); },
  tone(f, at, dur, vol, type = 'sine') { if (!ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur); },
  bell() { for (const at of [0, 0.16]) for (const f of [2093, 3140, 4186]) this.tone(f, at, 0.7, 0.12); },
  snap() { this.tone(180, 0, 0.12, 0.6, 'square'); this.tone(920, 0, 0.06, 0.3, 'triangle'); },
  creak() { if (!ac) return; const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(320, t + 0.35); g.gain.setValueAtTime(0.13, t); g.gain.linearRampToValueAtTime(0, t + 0.4); o.connect(g).connect(out); o.start(t); o.stop(t + 0.4); },
  crash() { for (const [f, at] of [[90, 0], [230, 0.03], [610, 0.05], [410, 0.16], [1220, 0.2], [700, 0.34]]) this.tone(f, at, 0.3, 0.35, 'triangle'); },
  fanfare() { [523, 659, 784, 1047].forEach((f, i) => { this.tone(f, i * 0.13, 0.5, 0.22, 'triangle'); this.tone(f / 2, i * 0.13, 0.5, 0.14, 'square'); }); },
};
