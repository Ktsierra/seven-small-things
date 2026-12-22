let ac, out, hiss;
export const speaker = {
  on: true,
  wake() { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); if (!out) { out = ac.createGain(); out.gain.value = 0.16; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 5200; out.connect(f).connect(ac.destination); hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = hiss.getChannelData(0); let v = 0; for (let i = 0; i < d.length; i++) { if (i % 6 === 0) v = Math.random() * 2 - 1; d[i] = v; } } } catch { ac = null; } },
  play(list) { for (const [kind, note, frames] of list) kind === 'beep' ? this.beep(note, frames / 60) : this.noise(frames / 60); },
  beep(note, len, at = 0, vol = 1) { if (!ac || !this.on) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = 440 * 2 ** ((Math.max(0, Math.min(120, note)) - 69) / 12); g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + len * 0.6); g.gain.linearRampToValueAtTime(0, t + len + 0.02); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.03); },
  noise(len, at = 0, vol = 1.2) { if (!ac || !this.on) return; const t = ac.currentTime + at, s = ac.createBufferSource(), g = ac.createGain(); s.buffer = hiss; s.loop = true; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.01, t + len + 0.05); s.connect(g).connect(out); s.start(t, Math.random()); s.stop(t + len + 0.06); },
  slot() { this.noise(0.09, 0, 0.5); this.noise(0.05, 0.13, 0.9); this.beep(40, 0.04, 0.16, 0.6); },
};
