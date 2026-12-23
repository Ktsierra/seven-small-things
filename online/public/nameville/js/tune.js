// Every name has a tune: letters pick notes from a scale, vowels ring longer.
import { words } from './letters.js';

const SCALE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];     // C major, a little over an octave
export function melody(text) {
  const w = words(text), notes = [];
  if (!w.length) return notes;
  let beat = 0;
  const key = (w.join('').split('').reduce((s, c) => s + c.charCodeAt(0), 0) % 5) - 2;
  for (let round = 0; round < 2; round++) {
    for (const word of w) {
      [...word].forEach((c, i) => {
        const v = /[A-Z]/.test(c) ? c.charCodeAt(0) - 65 : 26 + +c;
        const long = 'AEIOUY'.includes(c);
        let n = SCALE[(v * 3 + (round ? 2 : 0)) % SCALE.length];
        if (i === word.length - 1) n = [0, 4, 7, 12][v % 4];              // land somewhere that sounds finished
        notes.push({ at: beat, n: 72 + key + n, long });
        if (i % 2 === 0) notes.push({ at: beat, n: 60 + key + [0, 5, 7, 9][Math.floor(i / 2) % 4], soft: true });
        beat += long ? 1.5 : 1;
      });
      beat += 1;
    }
  }
  notes.push({ at: beat, n: 72 + key, long: true }, { at: beat, n: 60 + key, soft: true }, { at: beat + 0.06, n: 76 + key, soft: true }, { at: beat + 0.12, n: 79 + key, soft: true });
  notes.length_ = beat + 3;
  return notes;
}

let ac, bus, playing = [];
// everything goes through one place, so a film can listen in
function wake() { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (!bus) { bus = ac.createGain(); bus.connect(ac.destination); } ac.resume(); }
/** What you hear, as a track for a video. */
export function listen() { wake(); const d = ac.createMediaStreamDestination(); bus.connect(d); return { track: d.stream.getAudioTracks()[0], done() { bus.disconnect(d); } }; }
export function stop() { for (const o of playing) try { o.stop(); } catch {} playing = []; }
export function play(text) {
  wake(); stop();
  const notes = melody(text), beat = 0.27, t0 = ac.currentTime + 0.1;
  const out = ac.createGain(); out.gain.value = 0.32;
  const echo = ac.createDelay(1), fb = ac.createGain(), wet = ac.createGain(); echo.delayTime.value = 0.21; fb.gain.value = 0.34; wet.gain.value = 0.35;
  out.connect(bus); out.connect(echo); echo.connect(fb).connect(echo); echo.connect(wet).connect(bus);
  for (const k of notes) {
    const f = 440 * 2 ** ((k.n - 69) / 12), t = t0 + k.at * beat + (Math.random() - 0.5) * 0.012, len = k.long ? 2.6 : 1.7;
    for (const [mul, vol, d] of [[1, 1, len], [2.0, 0.28, len * 0.5], [5.4, 0.16, 0.16], [8.9, 0.06, 0.07]]) {     // comb of a music box
      const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * mul; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * (k.soft ? 0.34 : 0.8), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + d); o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.05); playing.push(o);
    }
  }
  return (notes.length_ || 0) * beat;
}
export function clink(v) {
  if (!ac || v < 0.15) return; const t = ac.currentTime;
  for (const f of [2300, 3650]) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(Math.min(0.05, v * 0.03), t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.25); o.connect(g).connect(bus); o.start(t); o.stop(t + 0.3); }
}
