//! A pixel canvas for terminals.
//!
//! The world is measured in square pixels, two per character cell. Creatures are drawn
//! at twice that resolution sideways, so a cell really holds four samples:
//!
//!     a b     and is shown as whichever of ▀ ▌ ▚ ▘ ▝ ▖ ▗ and two colours
//!     c d     comes closest.
use std::fmt::Write;
use unicode_width::UnicodeWidthChar;

#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Rgb(pub f32, pub f32, pub f32);

impl Rgb {
    pub const fn hex(h: u32) -> Rgb {
        Rgb(((h >> 16) & 255) as f32 / 255.0, ((h >> 8) & 255) as f32 / 255.0, (h & 255) as f32 / 255.0)
    }
    pub fn mix(self, o: Rgb, t: f32) -> Rgb {
        let t = t.clamp(0.0, 1.0);
        Rgb(self.0 + (o.0 - self.0) * t, self.1 + (o.1 - self.1) * t, self.2 + (o.2 - self.2) * t)
    }
    pub fn scale(self, k: f32) -> Rgb { Rgb(self.0 * k, self.1 * k, self.2 * k) }
    pub fn add(self, k: f32) -> Rgb { Rgb(self.0 + k, self.1 + k, self.2 + k) }
    /// Hue 0..1, saturation and lightness 0..1.
    pub fn hsl(h: f32, s: f32, l: f32) -> Rgb {
        let f = |n: f32| {
            let k = (n + h.rem_euclid(1.0) * 12.0) % 12.0;
            l - s * l.min(1.0 - l) * (k - 3.0).min(9.0 - k).clamp(-1.0, 1.0)
        };
        Rgb(f(0.0), f(8.0), f(4.0))
    }
    fn bytes(self) -> [u8; 3] {
        let b = |v: f32| (v.clamp(0.0, 1.0) * 255.0 + 0.5) as u8;
        [b(self.0), b(self.1), b(self.2)]
    }
}

#[derive(Clone, Copy, PartialEq)]
pub struct Cell { pub ch: char, pub fg: [u8; 3], pub bg: [u8; 3], pub bold: bool }

/// The right half of a character that is two cells wide.
const HALF: char = '\0';
/// How many cells a piece of text takes. Many scripts and all emoji are two cells wide,
/// and accents that attach to the letter before them take none.
pub fn width(s: &str) -> usize { s.chars().map(wide).sum() }
fn wide(c: char) -> usize { if c.is_control() { 1 } else { c.width().unwrap_or(0) } }
pub fn clip(s: &str, n: usize) -> String {
    if width(s) <= n { return s.into(); }
    let (mut out, mut w) = (String::new(), 0);
    for c in s.chars() { if w + wide(c) > n.saturating_sub(1) { break; } w += wide(c); out.push(c); }
    if n > 0 { out.push('…'); }
    out
}

const BLANK: Cell = Cell { ch: '\u{1}', fg: [0; 3], bg: [0; 3], bold: false };

type Text = Option<(char, Rgb, Option<Rgb>, bool)>;

pub struct Canvas {
    pub cols: usize,
    pub rows: usize,
    pub w: usize,
    pub h: usize,
    px: Vec<Rgb>,
    text: Vec<Text>,
    last: Vec<Cell>,
    truecolor: bool,
}

impl Canvas {
    pub fn new(cols: usize, rows: usize, truecolor: bool) -> Canvas {
        let (cols, rows) = (cols.max(1), rows.max(1));
        Canvas { cols, rows, w: cols, h: rows * 2, px: vec![Rgb(0.0, 0.0, 0.0); cols * rows * 4], text: vec![None; cols * rows], last: vec![BLANK; cols * rows], truecolor }
    }
    pub fn get(&self, x: usize, y: usize) -> Rgb { let i = (y * self.w + x) * 2; self.px[i].mix(self.px[i + 1], 0.5) }
    pub fn set(&mut self, x: usize, y: usize, c: Rgb) { let i = (y * self.w + x) * 2; self.px[i] = c; self.px[i + 1] = c; }
    /// Paint one pixel with opacity; anything off the canvas is ignored.
    pub fn blend(&mut self, x: i32, y: i32, c: Rgb, a: f32) {
        if x < 0 || y < 0 || x >= self.w as i32 || y >= self.h as i32 || a <= 0.0 { return; }
        let i = (y as usize * self.w + x as usize) * 2;
        self.px[i] = self.px[i].mix(c, a);
        self.px[i + 1] = self.px[i + 1].mix(c, a);
    }
    /// Paint half a pixel: `x` counts half-widths. The caller keeps it in range.
    pub fn blend_half(&mut self, x: usize, y: usize, c: Rgb, a: f32) { let i = y * self.w * 2 + x; self.px[i] = self.px[i].mix(c, a); }
    pub fn clear_text(&mut self) { self.text.iter_mut().for_each(|t| *t = None); }
    /// Write text at a cell. With no background it floats on whatever is painted there.
    pub fn print(&mut self, col: i32, row: i32, s: &str, fg: Rgb, bg: Option<Rgb>, bold: bool) {
        if row < 0 || row >= self.rows as i32 { return; }
        let mut c = col;
        for ch in s.chars() {
            let n = wide(ch) as i32;
            if n == 0 { continue; }
            if n == 2 && c >= 0 && c + 1 < self.cols as i32 {
                self.put(c, row, Some((ch, fg, bg, bold)));
                self.put(c + 1, row, Some((HALF, fg, bg, bold)));
            } else {
                // half a wide character can't be drawn at the edge, so leave a gap
                for k in 0..n { self.put(c + k, row, Some((if ch.is_control() || n == 2 { ' ' } else { ch }, fg, bg, bold))); }
            }
            c += n;
        }
    }
    fn put(&mut self, c: i32, row: i32, t: Text) {
        if c < 0 || c >= self.cols as i32 { return; }
        let i = row as usize * self.cols + c as usize;
        // writing over one half of a wide character blanks the other half
        let half = |t: &Text| t.is_some_and(|t| t.0 == HALF);
        if half(&self.text[i]) && !half(&t) { if let Some(l) = &mut self.text[i - 1] { l.0 = ' '; } }
        if c + 1 < self.cols as i32 && half(&self.text[i + 1]) && !half(&self.text[i]) { if let Some(r) = &mut self.text[i + 1] { r.0 = ' '; } }
        self.text[i] = t;
    }

    /// What one character cell should show.
    pub fn cell(&self, c: usize, r: usize) -> Cell {
        match self.text[r * self.cols + c] {
            Some((ch, f, b, bold)) => Cell { ch, fg: f.bytes(), bg: b.unwrap_or_else(|| self.get(c, r * 2).mix(self.get(c, r * 2 + 1), 0.5)).bytes(), bold },
            None => { let i = r * 4 * self.w + c * 2; let j = i + self.w * 2; quad([self.px[i], self.px[i + 1], self.px[j], self.px[j + 1]]) }
        }
    }

    /// Escape codes that turn the previous frame into this one.
    pub fn diff(&mut self, out: &mut String) {
        let (mut fg, mut bg, mut bold) = (None, None, false);
        let mut cursor = (usize::MAX, 0);
        for r in 0..self.rows {
            for c in 0..self.cols {
                let cell = self.cell(c, r);
                let i = r * self.cols + c;
                if close(&self.last[i], &cell) { continue; }
                self.last[i] = cell;
                if cell.ch == HALF { continue; }        // its left half paints both
                if cursor != (c, r) { let _ = write!(out, "\x1b[{};{}H", r + 1, c + 1); }
                if cell.bold != bold { out.push_str(if cell.bold { "\x1b[1m" } else { "\x1b[22m" }); bold = cell.bold; }
                if fg != Some(cell.fg) && cell.ch != ' ' { self.color(out, 38, cell.fg); fg = Some(cell.fg); }
                if bg != Some(cell.bg) { self.color(out, 48, cell.bg); bg = Some(cell.bg); }
                out.push(cell.ch);
                cursor = (c + wide(cell.ch), r);
            }
        }
        if bold { out.push_str("\x1b[22m"); }
    }
    fn color(&self, out: &mut String, kind: u8, c: [u8; 3]) {
        let _ = if self.truecolor { write!(out, "\x1b[{};2;{};{};{}m", kind, c[0], c[1], c[2]) } else { write!(out, "\x1b[{};5;{}m", kind, xterm256(c)) };
    }
}

/// The glyph and two colours that best stand in for four samples.
fn quad(p: [Rgb; 4]) -> Cell {
    // which samples each glyph paints in the foreground: top-left, top-right, bottom-left, bottom-right
    const GLYPHS: [(char, [bool; 4]); 7] = [('▀', [true, true, false, false]), ('▌', [true, false, true, false]), ('▚', [true, false, false, true]), ('▘', [true, false, false, false]), ('▝', [false, true, false, false]), ('▖', [false, false, true, false]), ('▗', [false, false, false, true])];
    let gap = |a: Rgb, b: Rgb| (a.0 - b.0).powi(2) + (a.1 - b.1).powi(2) + (a.2 - b.2).powi(2);
    let mean = |on: &[bool; 4], want: bool| {
        let (mut s, mut n) = (Rgb(0.0, 0.0, 0.0), 0.0);
        for i in 0..4 { if on[i] == want { s = Rgb(s.0 + p[i].0, s.1 + p[i].1, s.2 + p[i].2); n += 1.0; } }
        s.scale(1.0 / n)
    };
    // most cells are plain water, where the two columns match exactly
    if p[0] == p[1] && p[2] == p[3] {
        let (f, b) = (p[0].bytes(), p[2].bytes());
        return if f == b { Cell { ch: ' ', fg: b, bg: b, bold: false } } else { Cell { ch: '▀', fg: f, bg: b, bold: false } };
    }
    let mut best = (f32::MAX, Cell { ch: ' ', fg: [0; 3], bg: [0; 3], bold: false });
    for (ch, on) in &GLYPHS {
        let (f, b) = (mean(on, true), mean(on, false));
        let e: f32 = (0..4).map(|i| gap(p[i], if on[i] { f } else { b })).sum();
        if e < best.0 { best = (e, Cell { ch: *ch, fg: f.bytes(), bg: b.bytes(), bold: false }); }
    }
    best.1
}

/// Water shimmers by a shade or two all the time. Skipping changes nobody can
/// see cuts the output by more than half, which matters over ssh.
fn close(a: &Cell, b: &Cell) -> bool {
    let near = |x: [u8; 3], y: [u8; 3]| x.iter().zip(y).all(|(p, q)| p.abs_diff(q) < 6);
    a.ch == b.ch && a.bold == b.bold && near(a.fg, b.fg) && near(a.bg, b.bg)
}

/// Nearest colour in the 256-colour palette, for terminals without true colour.
pub fn xterm256(c: [u8; 3]) -> u8 {
    const STEPS: [u8; 6] = [0, 95, 135, 175, 215, 255];
    let near = |v: u8| (0..6).min_by_key(|&i| STEPS[i].abs_diff(v)).unwrap();
    let q = c.map(near);
    let cube = q.map(|i| STEPS[i]);
    let avg = (c[0] as u32 + c[1] as u32 + c[2] as u32) / 3;
    let g = ((avg.saturating_sub(3)) / 10).min(23) as u8;
    let grey = 8 + g * 10;
    let d = |p: [u8; 3]| p.iter().zip(c).map(|(a, b)| (a.abs_diff(b) as u32).pow(2)).sum::<u32>();
    if d([grey; 3]) < d(cube) { 232 + g } else { (16 + 36 * q[0] + 6 * q[1] + q[2]) as u8 }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_second_identical_frame_sends_nothing() {
        let mut c = Canvas::new(20, 5, true);
        for y in 0..10 { for x in 0..20 { c.set(x, y, Rgb::hsl(x as f32 / 20.0, 0.5, y as f32 / 10.0)); } }
        let mut s = String::new();
        c.diff(&mut s);
        assert!(s.contains('▀'));
        s.clear();
        c.diff(&mut s);
        assert_eq!(s, "");
    }
    #[test]
    fn painting_off_the_edge_is_safe() {
        let mut c = Canvas::new(4, 2, true);
        c.blend(-3, 1, Rgb::hex(0xffffff), 1.0);
        c.blend(99, 99, Rgb::hex(0xffffff), 1.0);
        c.print(-2, 0, "hello there", Rgb::hex(0xffffff), None, false);
        c.print(0, 50, "x", Rgb::hex(0xffffff), None, false);
    }
    #[test]
    fn four_samples_become_the_right_glyph() {
        let (r, b) = (Rgb::hex(0xff0000), Rgb::hex(0x0000ff));
        assert_eq!(quad([r, r, b, b]).ch, '▀');
        assert_eq!(quad([r, b, r, b]).ch, '▌');
        assert_eq!(quad([b, b, b, r]).ch, '▗');
        assert_eq!(quad([r, r, r, r]).ch, ' ');
        let c = quad([r, b, b, r]);
        assert_eq!((c.ch, c.fg, c.bg), ('▚', [255, 0, 0], [0, 0, 255]));
    }
    #[test]
    fn palette_fallback_is_sensible() {
        assert_eq!(xterm256([255, 0, 0]), 196);
        assert_eq!(xterm256([0, 0, 0]), 16);
        assert_eq!(xterm256([128, 128, 128]), 244);
    }
}
