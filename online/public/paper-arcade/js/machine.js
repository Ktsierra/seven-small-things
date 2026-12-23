// The console. Runs a card's bytecode in a box it can't get out of: its own memory,
// its own screen, and a limit on how much it may do per frame. A card comes from a
// stranger's printer, so nothing in it is ever run as JavaScript.
import { OP } from './ops.js';
import { FONT } from './font.js';

export const SIZE = 128;
const BUDGET = 60000;     // steps per frame. Drawing costs more, by how much it draws

export class Machine {
  constructor(bytes, seed = 1) {
    this.screen = new Uint8Array(SIZE * SIZE);
    this.sounds = [];
    this.seed = seed;
    this.#load(bytes);
    this.reset();
  }

  #load(b) {
    let p = 0; const next = () => { if (p >= b.length) throw new Error('This card is cut short.'); return b[p++]; };
    this.title = String.fromCharCode(...Array.from({ length: next() }, next));
    this.sprites = Array.from({ length: next() }, () => Array.from({ length: 8 }, next));
    this.sizes = Array.from({ length: next() }, () => (next() << 8) | next());
    this.varCount = next();
    this.arity = Array.from({ length: next() }, next);
    this.frameAt = (next() << 8) | next();
    this.defs = this.arity.map(() => (next() << 8) | next());
    this.code = b.subarray(p);
    if (this.sizes.some(s => s > 4096)) throw new Error('This card asks for too much memory.');
  }

  reset() {
    this.vars = new Float64Array(256);
    this.lists = this.sizes.map(s => new Float64Array(s));
    this.time = 0; this.score = 0; this.over = false; this.shake = 0; this.halted = null; this.offset = [0, 0];
    this.held = 0; this.hit = false;
    this.screen.fill(0);
    this.#run(0);
  }

  // keys: 1 left, 2 right, 4 up, 8 down, 16 fire
  frame(keys = 0) {
    this.sounds.length = 0;
    if (this.over || this.halted) return;
    this.hit = !!(keys & 16) && !(this.held & 16); this.held = keys;
    this.#run(this.frameAt);
    this.time++;
    this.shake *= 0.86; if (this.shake < 0.4) this.shake = 0;
    this.offset = this.shake ? [Math.round(Math.sin(this.time * 7.1) * this.shake), Math.round(Math.cos(this.time * 9.7) * this.shake)] : [0, 0];
  }

  random() { let t = (this.seed = (this.seed + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

  #run(pc) {
    const c = this.code, V = this.vars, S = [], calls = [];
    let locals = [], left = BUDGET;
    const pop = () => { if (!S.length) throw new Error('This card is damaged.'); return S.pop(); };
    const i16 = () => { const v = (c[pc] << 8) | c[pc + 1]; pc += 2; return v > 32767 ? v - 65536 : v; };
    try {
      for (;;) {
        if (!(--left >= 0)) { this.halted = 'This game got stuck in a loop.'; return; }
        const op = c[pc++];
        if (op === undefined) throw new Error('This card is damaged.');
        if (op >= 128) { S.push(op - 128); continue; }
        if (op >= 96) throw new Error('This card is damaged.');
        if (op >= 80) { V[op - 80] = pop(); continue; }
        if (op >= 64) { S.push(V[op - 64]); continue; }
        let a, b, d, e, f;
        switch (op) {
          case OP.END: return;
          case OP.PUSH8: S.push(c[pc++]); break;
          case OP.PUSH16: S.push(i16()); break;
          case OP.PUSHF: S.push(i16() / 256); break;
          case OP.NEG8: S.push(-c[pc++]); break;
          case OP.GET: S.push(V[c[pc++]]); break;
          case OP.SET: V[c[pc++]] = pop(); break;
          case OP.LGET: S.push(locals[c[pc++]] ?? 0); break;
          case OP.LSET: locals[c[pc++]] = pop(); break;
          case OP.AGET: a = this.lists[c[pc++]]; b = Math.floor(pop()); S.push(a?.[b] ?? 0); break;       // off the end reads as zero
          case OP.ASET: a = this.lists[c[pc++]]; d = pop(); b = Math.floor(pop()); if (a && b >= 0 && b < a.length) a[b] = d; break;
          case OP.ADD: b = pop(); S.push(pop() + b); break;
          case OP.SUB: b = pop(); S.push(pop() - b); break;
          case OP.MUL: b = pop(); S.push(pop() * b); break;
          case OP.DIV: b = pop(); a = pop(); S.push(b ? a / b : 0); break;
          case OP.MOD: b = pop(); a = pop(); S.push(b ? a - Math.floor(a / b) * b : 0); break;
          case OP.NEG: S.push(-pop()); break;
          case OP.NOT: S.push(pop() ? 0 : 1); break;
          case OP.LT: b = pop(); S.push(+(pop() < b)); break;
          case OP.GT: b = pop(); S.push(+(pop() > b)); break;
          case OP.LE: b = pop(); S.push(+(pop() <= b)); break;
          case OP.GE: b = pop(); S.push(+(pop() >= b)); break;
          case OP.EQ: b = pop(); S.push(+(pop() === b)); break;
          case OP.NE: b = pop(); S.push(+(pop() !== b)); break;
          case OP.AND: b = pop(); a = pop(); S.push(+(!!a && !!b)); break;
          case OP.OR: b = pop(); a = pop(); S.push(+(!!a || !!b)); break;
          case OP.JMP: d = c[pc++]; pc += d; break;
          case OP.JZ: d = c[pc++]; if (!pop()) pc += d; break;
          case OP.JMPL: d = (c[pc] << 8) | c[pc + 1]; pc += 2 + d; break;
          case OP.JZL: d = (c[pc] << 8) | c[pc + 1]; pc += 2; if (!pop()) pc += d; break;
          case OP.BACK: d = c[pc]; pc -= 1 + d; break;
          case OP.BACKL: d = (c[pc] << 8) | c[pc + 1]; pc -= 1 + d; break;
          case OP.CALL: {
            const id = c[pc++]; if (this.defs[id] === undefined) throw new Error('This card is damaged.');
            if (calls.length > 60) { this.halted = 'This game went round in circles.'; return; }
            calls.push([pc, locals]); locals = S.splice(S.length - this.arity[id], this.arity[id]); pc = this.defs[id]; break;
          }
          case OP.RET: { if (!calls.length) return; const v = pop(); [pc, locals] = calls.pop(); S.push(v); break; }
          case OP.DROP: pop(); break;
          case OP.LEFT: S.push(+!!(this.held & 1)); break;
          case OP.RIGHT: S.push(+!!(this.held & 2)); break;
          case OP.UP: S.push(+!!(this.held & 4)); break;
          case OP.DOWN: S.push(+!!(this.held & 8)); break;
          case OP.FIRE: S.push(+!!(this.held & 16)); break;
          case OP.HIT: S.push(+this.hit); break;
          case OP.TIME: S.push(this.time); break;
          case OP.SCORE: S.push(this.score); break;
          case OP.SCORES: this.score = pop(); break;
          case OP.RND: S.push(this.random() * pop()); break;
          case OP.FLR: S.push(Math.floor(pop())); break;
          case OP.ABS: S.push(Math.abs(pop())); break;
          case OP.MIN: b = pop(); S.push(Math.min(pop(), b)); break;
          case OP.MAX: b = pop(); S.push(Math.max(pop(), b)); break;
          case OP.SIN: S.push(Math.sin(pop() * Math.PI / 180)); break;
          case OP.COS: S.push(Math.cos(pop() * Math.PI / 180)); break;
          case OP.SGN: S.push(Math.sign(pop())); break;
          case OP.CLS: this.screen.fill(pop() & 15); left -= 100; break;
          case OP.RECT: f = pop(); e = pop(); d = pop(); b = pop(); a = pop(); left -= 20 + (this.rect(a, b, d, e, f) / 32 || 0); break;
          case OP.CIRC: e = pop(); d = pop(); b = pop(); a = pop(); this.circ(a, b, d, e); left -= 30 + (Math.min(200, Math.abs(d)) * 10 || 0); break;
          case OP.LINE: f = pop(); e = pop(); d = pop(); b = pop(); a = pop(); left -= 20 + (this.line(a, b, d, e, f) || 0); break;
          case OP.DOT: d = pop(); b = pop(); a = pop(); this.dot(Math.floor(a), Math.floor(b), d); break;
          case OP.SPR: e = pop(); d = pop(); b = pop(); a = pop(); this.sprite(a, b, d, e); left -= 40; break;
          case OP.TEXT: { const n = c[pc++], s = String.fromCharCode(...c.subarray(pc, pc + n)); pc += n; d = pop(); b = pop(); a = pop(); this.print(s, a, b, d); left -= 10 + n * 12; break; }
          case OP.NUM: e = pop(); d = pop(); b = pop(); a = pop(); this.print(String(Math.floor(a)), b, d, e); left -= 60; break;
          case OP.BEEP: b = pop(); a = pop(); if (this.sounds.length < 6) this.sounds.push(['beep', a, Math.max(1, Math.min(60, b))]); break;
          case OP.NOISE: a = pop(); if (this.sounds.length < 6) this.sounds.push(['noise', 0, Math.max(1, Math.min(60, a))]); break;
          case OP.SHAKE: this.shake = Math.min(12, Math.max(this.shake, pop())); break;
          case OP.OVER: this.over = true; break;                 // the frame still finishes drawing
          default: throw new Error('This card is damaged.');
        }
        if (S.length > 256) throw new Error('This card is damaged.');
      }
    } catch (err) { this.halted = err.message; }
  }

  // -------------------------------------------------------------- drawing
  dot(x, y, col) { if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) this.screen[y * SIZE + x] = col & 15; }
  rect(x, y, w, h, col) {
    const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y)), x1 = Math.min(SIZE, Math.floor(x + w)), y1 = Math.min(SIZE, Math.floor(y + h));
    for (let j = y0; j < y1; j++) if (x1 > x0) this.screen.fill(col & 15, j * SIZE + x0, j * SIZE + x1);
    return Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  }
  circ(x, y, r, col) { r = Math.min(200, Math.abs(r)); x = Math.floor(x); y = Math.floor(y); for (let j = -Math.ceil(r); j <= r; j++) { const w = Math.floor(Math.sqrt(Math.max(0, r * r - j * j + r * 0.6))); if (y + j >= 0 && y + j < SIZE) this.rect(x - w, y + j, w * 2 + 1, 1, col); } }
  line(x0, y0, x1, y1, col) { [x0, y0, x1, y1] = [x0, y0, x1, y1].map(v => Math.max(-999, Math.min(999, Math.floor(v)))); const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i++) this.dot(Math.round(x0 + ((x1 - x0) * i) / (n || 1)), Math.round(y0 + ((y1 - y0) * i) / (n || 1)), col); return n; }
  // a negative colour flips the sprite left to right (-16 flips colour 0)
  sprite(id, x, y, col) { const s = this.sprites[Math.floor(id)]; if (!s) return; x = Math.floor(x); y = Math.floor(y); const flip = col < 0, k = Math.abs(col) & 15; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) if (s[j] & (flip ? 1 << i : 128 >> i)) this.dot(x + i, y + j, k); }
  print(s, x, y, col) { x = Math.floor(x); y = Math.floor(y); for (const ch of s.toUpperCase()) { const g = FONT[ch]; if (g) for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if ((g >> (14 - j * 3 - i)) & 1) this.dot(x + i, y + j, col); x += 4; } }
}
