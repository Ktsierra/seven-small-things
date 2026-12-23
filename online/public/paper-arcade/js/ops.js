// The machine's vocabulary, shared by the compiler and the machine itself.
// Bytes 128..255 push the numbers 0..127. 64..79 read the first sixteen
// variables and 80..95 write them, so the common cases take a single byte.
export const OP = {};
const names = [
  'END', 'PUSH8', 'PUSH16', 'PUSHF', 'NEG8',          // constants: 0..255, 16-bit signed, 8.8 fixed point, 0..-255
  'GET', 'SET', 'LGET', 'LSET', 'AGET', 'ASET',       // variables, locals, arrays
  'ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'NEG', 'NOT',
  'LT', 'GT', 'LE', 'GE', 'EQ', 'NE', 'AND', 'OR',
  'JMP', 'JZ', 'JMPL', 'JZL', 'BACK', 'BACKL',        // short and long jumps, forward and backward
  'CALL', 'RET', 'DROP',
  'LEFT', 'RIGHT', 'UP', 'DOWN', 'FIRE', 'HIT', 'TIME', 'SCORE', 'SCORES',
  'RND', 'FLR', 'ABS', 'MIN', 'MAX', 'SIN', 'COS', 'SGN',
  'CLS', 'RECT', 'CIRC', 'LINE', 'DOT', 'SPR', 'TEXT', 'NUM',
  'BEEP', 'NOISE', 'SHAKE', 'OVER',
];
names.forEach((n, i) => { OP[n] = i; });
export const NAMES = names;
if (names.length > 64) throw new Error('too many instructions: ' + names.length);

// how a word in the language maps to an instruction: [op, arguments, gives a value]
export const WORDS = {
  left: ['LEFT', 0, 1], right: ['RIGHT', 0, 1], up: ['UP', 0, 1], down: ['DOWN', 0, 1], fire: ['FIRE', 0, 1], hit: ['HIT', 0, 1], time: ['TIME', 0, 1],
  rnd: ['RND', 1, 1], flr: ['FLR', 1, 1], abs: ['ABS', 1, 1], min: ['MIN', 2, 1], max: ['MAX', 2, 1], sin: ['SIN', 1, 1], cos: ['COS', 1, 1], sgn: ['SGN', 1, 1],
  cls: ['CLS', 1, 0], rect: ['RECT', 5, 0], circ: ['CIRC', 4, 0], line: ['LINE', 5, 0], dot: ['DOT', 3, 0], spr: ['SPR', 4, 0], num: ['NUM', 4, 0],
  beep: ['BEEP', 2, 0], noise: ['NOISE', 1, 0], shake: ['SHAKE', 1, 0], over: ['OVER', 0, 0],
};
export const COLORS = { ink: 0, slate: 1, grey: 2, silver: 3, white: 4, red: 5, orange: 6, yellow: 7, lime: 8, green: 9, teal: 10, cyan: 11, blue: 12, indigo: 13, purple: 14, peach: 15 };
export const PALETTE = ['#17162b', '#3b3a5c', '#7b7aa0', '#cfcde2', '#ffffff', '#ff3f6e', '#ff8a2b', '#ffd93b', '#a6e05a', '#2fb56b', '#14706d', '#35d0e8', '#3a78f2', '#3535a8', '#a455e0', '#ffb8a0'];
