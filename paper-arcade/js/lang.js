// The compiler. Source text in, a few hundred bytes out.
//
//   title "Moth"
//   sprite wing ".XX..XX. XXXXXXXX ..."   (eight rows of eight)
//   var x = 60, y = 20
//   list star[40]
//   def move(n) { x += n }
//   start { x = 60 }
//   frame { cls ink  if left { move(-2) }  spr wing, x, y, yellow }
import { OP, WORDS, COLORS } from './ops.js';

export class SlipError extends Error { constructor(msg, line) { super(line ? `Line ${line}: ${msg}` : msg); this.line = line; } }

// ------------------------------------------------------------------ reading
const TOKEN = /\s+|\/\/[^\n]*|(\d+\.\d+|\d+|\.\d+)|([A-Za-z_]\w*)|"([^"\n]*)"|(<=|>=|==|!=|\+=|-=|\*=|\/=|[-+*/%<>=(){}\[\],])/gy;
function tokens(src) {
  const out = []; let line = 1, at = 0;
  TOKEN.lastIndex = 0;
  while (at < src.length) {
    TOKEN.lastIndex = at;
    const m = TOKEN.exec(src);
    if (!m) throw new SlipError(`I don't understand “${src.slice(at, at + 12).split('\n')[0]}”.`, line);
    if (m[1] !== undefined) out.push({ k: 'num', v: +m[1], line });
    else if (m[2] !== undefined) out.push({ k: 'word', v: m[2], line });
    else if (m[3] !== undefined) out.push({ k: 'str', v: m[3], line });
    else if (m[4] !== undefined) out.push({ k: 'sym', v: m[4], line });
    line += (m[0].match(/\n/g) || []).length; at = TOKEN.lastIndex;
  }
  out.push({ k: 'end', v: 'the end', line });
  return out;
}

const RESERVED = new Set(['title', 'sprite', 'var', 'list', 'def', 'start', 'frame', 'if', 'else', 'while', 'for', 'to', 'step', 'return', 'and', 'or', 'not', 'text', 'score', ...Object.keys(WORDS)]);

export function compile(src) {
  const T = tokens(src); let p = 0;
  const peek = v => T[p].k !== 'str' && T[p].v === v;
  const fail = (msg, t = T[p]) => { throw new SlipError(msg, t.line); };
  const eat = v => (peek(v) ? (p++, true) : false);
  const need = (v, why) => { if (!eat(v)) fail(`expected “${v}”${why ? ' ' + why : ''} but found “${T[p].v}”.`); };
  const name = what => { const t = T[p]; if (t.k !== 'word') fail(`expected a name for the ${what}.`); if (RESERVED.has(t.v) || t.v in COLORS) fail(`“${t.v}” already means something, so it can't be the name of a ${what}.`); p++; return t.v; };

  let title = 'Untitled';
  const vars = new Map(), lists = new Map(), sprites = new Map(), defs = new Map();
  const spriteBytes = [], listSizes = [], inits = [];
  let start = null, frame = null;

  // ---------------------------------------------------------------- parsing
  const taken = n => { if (vars.has(n) || lists.has(n) || sprites.has(n) || defs.has(n)) fail(`“${n}” is already used.`, T[p - 1]); };
  const addVar = n => { if (vars.size >= 200) fail('that is too many variables.'); vars.set(n, vars.size); return vars.get(n); };

  function program() {
    // first pass over definitions, so they can be used before they appear
    for (let i = 0, depth = 0; i < T.length - 1; i++) { if (T[i].k === 'sym' && T[i].v === '{') depth++; if (T[i].k === 'sym' && T[i].v === '}') depth--; if (!depth && T[i].k === 'word' && T[i].v === 'def' && T[i + 1].k === 'word') defs.set(T[i + 1].v, { id: defs.size, args: [], body: null }); }
    while (T[p].k !== 'end') {
      const t = T[p];
      if (eat('title')) { if (T[p].k !== 'str') fail('the title goes in quotes.'); title = T[p++].v.slice(0, 24); }
      else if (eat('sprite')) sprite();
      else if (eat('var')) do { const n = name('variable'); taken(n); const id = addVar(n); if (eat('=')) inits.push([id, expr({})]); } while (eat(','));
      else if (eat('list')) do { const n = name('list'); taken(n); need('[', 'and a size'); const s = T[p++]; if (s.k !== 'num' || s.v < 1 || s.v > 4096) fail('a list needs a size from 1 to 4096.', s); need(']'); lists.set(n, lists.size); listSizes.push(s.v); } while (eat(','));
      else if (eat('def')) { if (T[p].k !== 'word') fail('“def” needs a name, like def jump() { }.'); const n = T[p++].v, d = defs.get(n); if (!d || d.body || vars.has(n) || lists.has(n) || sprites.has(n) || RESERVED.has(n)) fail(`“${n}” is already used.`, t); const scope = {}; need('('); if (!peek(')')) do { const a = name('input'); scope[a] = d.args.length; d.args.push(a); } while (eat(',')); need(')'); d.scope = scope; d.body = block(scope); }
      else if (eat('start')) { if (start) fail('there can only be one “start”.', t); start = block({}); }
      else if (eat('frame')) { if (frame) fail('there can only be one “frame”.', t); frame = block({}); }
      else fail(`“${t.v}” can't go here. A card is made of title, sprite, var, list, def, start and frame.`);
    }
    if (!frame) throw new SlipError('Every game needs a “frame { }”: what happens sixty times a second.');
  }

  function sprite() {
    const n = name('sprite'); taken(n);
    const t = T[p]; let rows = '';
    while (T[p].k === 'str') rows += T[p++].v + ' ';
    rows = rows.trim().split(/\s+/);
    if (rows.length !== 8 || rows.some(r => r.length !== 8)) fail(`sprite “${n}” needs eight rows of eight, and has ${rows.length} row${rows.length === 1 ? '' : 's'}${rows.some(r => r.length !== 8) ? ', some the wrong width' : ''}.`, t);
    sprites.set(n, sprites.size);
    for (const r of rows) spriteBytes.push([...r].reduce((b, c) => b * 2 + (c !== '.' ? 1 : 0), 0));
  }

  function block(scope) { need('{'); const out = []; while (!eat('}')) { if (T[p].k === 'end') fail('a “{” was never closed.'); out.push(statement(scope)); } return out; }
  const depthOf = scope => Object.keys(scope).length;

  function statement(scope) {
    const t = T[p], line = t.line;
    if (eat('if')) { const c = expr(scope), yes = block(scope); let no = null; if (eat('else')) no = peek('if') ? [statement(scope)] : block(scope); return { k: 'if', c, yes, no, line }; }
    if (eat('while')) return { k: 'while', c: expr(scope), body: block(scope), line };
    if (eat('for')) {
      const n = T[p]; let id;
      if (n.k === 'word' && !(n.v in scope) && !vars.has(n.v)) { const v = name('counter'); taken(v); id = addVar(v); } else { p++; if (!vars.has(n.v)) fail(`“${n.v}” can't be a counter.`, n); id = vars.get(n.v); }
      need('='); const from = expr(scope); need('to'); const to = expr(scope); const by = eat('step') ? expr(scope) : null;
      return { k: 'for', id, from, to, by, body: block(scope), line };
    }
    if (eat('return')) { if (peek('}')) return { k: 'return', e: null, line }; return { k: 'return', e: expr(scope), line }; }
    if (eat('text')) { const paren = eat('('); if (T[p].k !== 'str') fail('text needs words in quotes first.'); const s = T[p++].v; const args = []; for (let i = 0; i < 3; i++) { need(',', '(text takes words, x, y and a colour)'); args.push(expr(scope)); } if (paren) need(')'); return { k: 'text', s, args, line }; }
    if (t.k !== 'word') fail(`“${t.v}” can't start a line.`);
    p++;
    if (t.v in WORDS) {
      const [op, n, gives] = WORDS[t.v];
      if (gives) fail(`“${t.v}” is a value. Use it inside something, like “if ${t.v} { }”.`, t);
      const args = []; const paren = n > 0 && peek('(') && closesAtEnd(); if (paren) p++;
      for (let i = 0; i < n; i++) { if (i) need(',', `(“${t.v}” takes ${n} values)`); args.push(expr(scope)); }
      if (paren) need(')');
      return { k: 'do', op, args, line };
    }
    if (defs.has(t.v)) return { k: 'call', e: call(t, scope), line };
    // assignment
    let target;
    if (t.v === 'score') target = { k: 'score' };
    else if (t.v in scope) target = { k: 'local', id: scope[t.v] };
    else if (lists.has(t.v)) { need('['); const i = expr(scope); need(']'); target = { k: 'item', id: lists.get(t.v), i }; }
    else if (vars.has(t.v)) target = { k: 'var', id: vars.get(t.v) };
    else fail(`I don't know “${t.v}”. Is it missing a “var ${t.v} = 0” at the top?`, t);
    const how = T[p++];
    if (!['=', '+=', '-=', '*=', '/='].includes(how.v)) fail(`expected “=” after “${t.v}”.`, how);
    const e = expr(scope);
    return { k: 'set', target, e: how.v === '=' ? e : { k: 'bin', op: { '+=': 'ADD', '-=': 'SUB', '*=': 'MUL', '/=': 'DIV' }[how.v], a: target, b: e }, line };
  }
  // rect(1, 2, 3, 4, 5) and rect (x + 1) * 2, ... are both fine
  function closesAtEnd() { let d = 0; for (let i = p; i < T.length; i++) { if (T[i].v === '(' && T[i].k === 'sym') d++; if (T[i].v === ')' && T[i].k === 'sym' && !--d) { const n = T[i + 1]; return !(n.k === 'sym' && /^([-+*/%<>,]|[<>=!]=)$/.test(n.v)); } } return false; }

  function call(t, scope) { const d = defs.get(t.v), args = []; need('('); if (!peek(')')) do args.push(expr(scope)); while (eat(',')); need(')'); return { k: 'call', d, name: t.v, args, line: t.line }; }

  const LEVELS = [{ or: 'OR' }, { and: 'AND' }, { '<': 'LT', '>': 'GT', '<=': 'LE', '>=': 'GE', '==': 'EQ', '!=': 'NE' }, { '+': 'ADD', '-': 'SUB' }, { '*': 'MUL', '/': 'DIV', '%': 'MOD' }];
  function expr(scope, lv = 0) {
    if (lv === LEVELS.length) return unary(scope);
    let a = expr(scope, lv + 1);
    while (T[p].k !== 'str' && T[p].k !== 'num' && Object.hasOwn(LEVELS[lv], T[p].v)) { const op = LEVELS[lv][T[p++].v]; a = fold({ k: 'bin', op, a, b: expr(scope, lv + 1) }); }
    return a;
  }
  function unary(scope) {
    if (eat('-')) return fold({ k: 'neg', e: unary(scope) });
    if (eat('not')) return { k: 'not', e: unary(scope) };
    const t = T[p++];
    if (t.k === 'num') return { k: 'num', v: t.v };
    if (t.k === 'sym' && t.v === '(') { const e = expr(scope); need(')'); return e; }
    if (t.k !== 'word') fail(`expected a value but found “${t.v}”.`, t);
    if (t.v in COLORS) return { k: 'num', v: COLORS[t.v] };
    if (t.v in WORDS) {
      const [op, n, gives] = WORDS[t.v]; if (!gives) fail(`“${t.v}” does something, it isn't a value.`, t);
      const args = []; if (n) { need('('); for (let i = 0; i < n; i++) { if (i) need(','); args.push(expr(scope)); } need(')'); }
      return { k: 'fn', op, args };
    }
    if (t.v === 'score') return { k: 'score' };
    if (t.v in scope) return { k: 'local', id: scope[t.v] };
    if (vars.has(t.v)) return { k: 'var', id: vars.get(t.v) };
    if (sprites.has(t.v)) return { k: 'num', v: sprites.get(t.v) };
    if (lists.has(t.v)) { need('[', `(“${t.v}” is a list)`); const i = expr(scope); need(']'); return { k: 'item', id: lists.get(t.v), i }; }
    if (defs.has(t.v)) return call(t, scope);
    fail(`I don't know “${t.v}”. Is it missing a “var ${t.v} = 0” at the top?`, t);
  }
  function fold(e) {
    if (e.k === 'neg' && e.e.k === 'num') return { k: 'num', v: -e.e.v };
    if (e.k === 'bin' && e.a.k === 'num' && e.b.k === 'num') { const [a, b] = [e.a.v, e.b.v], v = { ADD: a + b, SUB: a - b, MUL: a * b, DIV: b ? a / b : 0 }[e.op]; if (v !== undefined && Math.abs(v) < 32768 && Number.isInteger(v * 256)) return { k: 'num', v }; }
    return e;
  }

  program();

  // ---------------------------------------------------------------- writing
  // Code is a list of bytes and jump placeholders; sizes settle in a few rounds.
  const code = []; const label = () => ({ at: 0 });
  const emit = (...b) => code.push(...b);
  function number(v) {
    if (Number.isInteger(v)) {
      if (v >= 0 && v < 128) return emit(128 + v);
      if (v >= 0 && v < 256) return emit(OP.PUSH8, v);
      if (v < 0 && v > -256) return emit(OP.NEG8, -v);
      if (v >= -32768 && v < 32768) return emit(OP.PUSH16, (v >> 8) & 255, v & 255);
      throw new SlipError(`${v} is too big. Numbers go up to 32767.`);
    }
    // fractions are stored in steps of 1/256, which is no good for something like 0.0009.
    // When that's too coarse, or no shorter, write it as one whole number over another
    const f = Math.round(v * 256), fine = f >= -32768 && f <= 32767 && Math.abs(f / 256 - v) <= Math.abs(v) * 0.002, r = ratio(v);
    if (fine && (f / 256 === v || !r || r.size > 3)) return emit(OP.PUSHF, (f >> 8) & 255, f & 255);
    if (!r) { if (Math.abs(v) < 1 && v) throw new SlipError(`${v} is too small. The smallest fraction is about 0.00004.`); return number(Math.round(v)); }
    number(r.a); number(r.b); emit(OP.DIV);
  }
  const bytesFor = n => (n >= 0 && n < 128 ? 1 : Math.abs(n) < 256 ? 2 : 3);
  function ratio(v) {
    let best = null;
    // what people write is a decimal, so its own tenths, hundredths and so on come first
    for (const b of [10, 100, 1000, 10000]) { const a = Math.round(v * b); if (a && Math.abs(a) < 32768 && Math.abs(a / b - v) < 1e-9) { best = { a, b, size: bytesFor(a) + bytesFor(b) + 1, off: 0 }; break; } }
    for (let b = 2; b < 32768; b++) { const a = Math.round(v * b); if (!a || Math.abs(a) > 32767 || Math.abs(a / b - v) > Math.abs(v) * 0.002) continue; const size = bytesFor(a) + bytesFor(b) + 1, off = Math.abs(a / b - v); if (!best || size < best.size || (size === best.size && off < best.off - 1e-12)) best = { a, b, size, off }; if (b > 255 && best.size <= 5) break; }
    return best;
  }
  function value(e) {
    switch (e.k) {
      case 'num': return number(e.v);
      case 'var': return e.id < 16 ? emit(64 + e.id) : emit(OP.GET, e.id);
      case 'local': return emit(OP.LGET, e.id);
      case 'score': return emit(OP.SCORE);
      case 'item': value(e.i); return emit(OP.AGET, e.id);
      case 'neg': value(e.e); return emit(OP.NEG);
      case 'not': value(e.e); return emit(OP.NOT);
      case 'bin': value(e.a); value(e.b); return emit(OP[e.op]);
      case 'fn': e.args.forEach(value); return emit(OP[e.op]);
      case 'call':
        if (!e.d.body) throw new SlipError(`“${e.name}” was never finished.`, e.line);
        if (e.args.length !== e.d.args.length) throw new SlipError(`“${e.name}” takes ${e.d.args.length} value${e.d.args.length === 1 ? '' : 's'}, not ${e.args.length}.`, e.line);
        e.args.forEach(value); return emit(OP.CALL, e.d.id);
    }
  }
  const jump = (kind, to) => code.push({ jump: kind, to, long: false });
  const mark = l => code.push({ label: l });
  function store(t) { if (t.k === 'score') emit(OP.SCORES); else if (t.k === 'local') emit(OP.LSET, t.id); else if (t.id < 16) emit(80 + t.id); else emit(OP.SET, t.id); }
  function run(list) {
    for (const s of list) switch (s.k) {
      case 'set': if (s.target.k === 'item') { value(s.target.i); value(s.e); emit(OP.ASET, s.target.id); } else { value(s.e); store(s.target); } break;
      case 'do': s.args.forEach(value); emit(OP[s.op]); break;
      case 'text': { s.args.forEach(value); const b = [...s.s].map(c => c.charCodeAt(0) & 127); emit(OP.TEXT, b.length, ...b); break; }
      case 'call': value(s.e); emit(OP.DROP); break;
      case 'return': if (s.e) value(s.e); else emit(128); emit(OP.RET); break;
      case 'if': { const no = label(), end = label(); value(s.c); jump('JZ', no); run(s.yes); if (s.no) jump('JMP', end); mark(no); if (s.no) { run(s.no); mark(end); } break; }
      case 'while': { const top = label(), end = label(); mark(top); value(s.c); jump('JZ', end); run(s.body); jump('BACK', top); mark(end); break; }
      case 'for': { const top = label(), end = label(), v = { k: 'var', id: s.id }; value(s.from); store(v); mark(top); value(v); value(s.to); emit(s.by && s.by.k === 'num' && s.by.v < 0 ? OP.GE : OP.LE); jump('JZ', end); run(s.body); value(v); value(s.by || { k: 'num', v: 1 }); emit(OP.ADD); store(v); jump('BACK', top); mark(end); break; }
    }
  }
  const entries = [];
  const part = fn => { const l = label(); mark(l); entries.push(l); fn(); };
  part(() => { inits.forEach(([id, e]) => { value(e); store({ k: 'var', id }); }); if (start) run(start); emit(OP.END); });
  part(() => { run(frame); emit(OP.END); });
  for (const d of defs.values()) part(() => { run(d.body); const last = code[code.length - 1]; if (last !== OP.RET || typeof last !== 'number') emit(128, OP.RET); else if (d.body[d.body.length - 1]?.k !== 'return') emit(128, OP.RET); });

  for (let again = true; again;) {
    again = false; let at = 0;
    for (const c of code) { if (c.label) c.label.at = at; else if (c.jump) { c.at = at; at += c.long ? 3 : 2; } else at++; }
    for (const c of code) if (c.jump && !c.long) { const d = c.jump === 'BACK' ? c.at - c.to.at : c.to.at - c.at - 2; if (d > 255 || d < 0) { c.long = true; again = true; } }
  }
  const bytes = [];
  for (const c of code) {
    if (c.label) continue;
    if (!c.jump) { bytes.push(c); continue; }
    const d = c.jump === 'BACK' ? c.at - c.to.at : c.to.at - c.at - (c.long ? 3 : 2), op = OP[c.jump + (c.long ? 'L' : '')];
    if (c.long) bytes.push(op, d >> 8, d & 255); else bytes.push(op, d);
  }

  // header: title, sprites, lists, entry points, then the code
  const name7 = [...title].map(c => c.charCodeAt(0) & 127);
  const out = [name7.length, ...name7, sprites.size, ...spriteBytes, listSizes.length];
  for (const s of listSizes) out.push(s >> 8, s & 255);
  out.push(vars.size, defs.size, ...[...defs.values()].map(d => d.args.length));
  entries.slice(1).forEach(e => out.push(e.at >> 8, e.at & 255));
  return { title, bytes: Uint8Array.from([...out, ...bytes]), code: bytes.length };
}
