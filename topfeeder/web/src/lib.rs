//! A thin door between a web page and the tank. No bindings generator: the page calls
//! plain functions and reads the finished character cells straight out of memory.
#![allow(dead_code, static_mut_refs)]
#[path = "../../src/canvas.rs"]
mod canvas;
#[path = "../../src/fish.rs"]
mod fish;
#[path = "../../src/procs.rs"]
mod procs;
#[path = "../../src/tank.rs"]
mod tank;
#[path = "../../src/ui.rs"]
mod ui;

use procs::{Demo, Source};
use std::cell::RefCell;
use ui::Key;

struct Page { app: ui::App, demo: Demo, canvas: canvas::Canvas, cells: Vec<u32>, clock: f32 }
thread_local!(static PAGE: RefCell<Option<Page>> = const { RefCell::new(None) });

fn with<T>(f: impl FnOnce(&mut Page) -> T) -> T { PAGE.with(|p| f(p.borrow_mut().as_mut().expect("open the tank first"))) }

#[no_mangle]
pub extern "C" fn open(cols: usize, rows: usize) {
    let (cols, rows) = (cols.clamp(20, 400), rows.clamp(8, 200));
    let mut p = Page { app: ui::App::new(cols, rows), demo: Demo::new(), canvas: canvas::Canvas::new(cols, rows, true), cells: vec![0; cols * rows * 3], clock: 0.0 };
    let (l, v) = p.demo.poll();
    p.app.table(l, v);
    for _ in 0..240 { p.app.step(1.0 / 30.0); }
    PAGE.with(|q| *q.borrow_mut() = Some(p));
}

#[no_mangle]
pub extern "C" fn resize(cols: usize, rows: usize) {
    with(|p| { let (c, r) = (cols.clamp(20, 400), rows.clamp(8, 200)); p.app.resize(c, r); p.canvas = canvas::Canvas::new(c, r, true); p.cells = vec![0; c * r * 3]; });
}

/// Moves time on and returns where the cells are: three numbers each, the character
/// (with the top bit set if bold, or 0 for the right half of a wide one), the colour in front and the colour behind.
#[no_mangle]
pub extern "C" fn frame(dt: f32) -> *const u32 {
    with(|p| {
        p.clock += dt;
        if p.clock > 1.0 { p.clock = 0.0; let (l, v) = p.demo.poll(); p.app.table(l, v); }
        for (id, force) in p.app.step(dt.min(0.1)) { if let Err(e) = p.demo.kill(id, force) { p.app.refused(id, e); } }
        p.app.paint(&mut p.canvas);
        let rgb = |c: [u8; 3]| (c[0] as u32) << 16 | (c[1] as u32) << 8 | c[2] as u32;
        for r in 0..p.canvas.rows { for c in 0..p.canvas.cols {
            let k = p.canvas.cell(c, r);
            let i = (r * p.canvas.cols + c) * 3;
            p.cells[i] = k.ch as u32 | (k.bold as u32) << 31;
            p.cells[i + 1] = rgb(k.fg);
            p.cells[i + 2] = rgb(k.bg);
        } }
        p.cells.as_ptr()
    })
}

/// A character, or one of: 1 next, 2 previous, 13 enter, 27 escape, 8 backspace.
#[no_mangle]
pub extern "C" fn key(code: u32) {
    let k = match code { 1 => Key::Next, 2 => Key::Prev, 13 => Key::Enter, 27 => Key::Esc, 8 => Key::Backspace, c => match char::from_u32(c) { Some(c) => Key::Char(c), None => return } };
    with(|p| { p.app.key(k); p.app.quit = false; });      // there is nowhere to quit to
}
#[no_mangle]
pub extern "C" fn click(col: u32, row: u32) { with(|p| p.app.click(col as u16, row as u16)); }
#[no_mangle]
pub extern "C" fn hover(col: u32, row: u32) { with(|p| p.app.hover(col as u16, row as u16)); }
#[no_mangle]
pub extern "C" fn scroll(by: i32) { with(|p| p.app.scroll(by)); }
