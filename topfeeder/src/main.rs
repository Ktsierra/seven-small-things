mod canvas;
mod fish;
mod procs;
mod real;
mod tank;
mod ui;

use canvas::Canvas;
use crossterm::{cursor, event::{self, Event as Term, KeyCode, KeyEvent, KeyEventKind, KeyModifiers, MouseButton, MouseEventKind}, execute, terminal};
use procs::{Demo, Id, No, Source};
use real::Real;
use std::io::{self, IsTerminal, Write};
use std::sync::{atomic::{AtomicBool, Ordering}, mpsc, Arc};
use std::time::{Duration, Instant};
use ui::{App, Key};

const HELP: &str = "topfeeder: a process monitor where every process is a fish

usage: topfeeder [options]

  --demo          a made-up computer, for trying things out safely
  --every <secs>  how often to look at the process table (default 1)
  --fps <n>       frames per second, 5 to 60 (default 24)
  --256           use the 256-colour palette
  --truecolor     use 24-bit colour even if the terminal doesn't advertise it
  --list          print the table once and exit
  --help, --version

reading the tank
  one fish          one process. Same program, same species, and they school together
  size              memory
  speed, bubbles    CPU. A fish that glows red is using more than one core's worth
  water level       how full the computer's memory is
  green water       a busy CPU
  specks            processes under 5 MB
  skeletons         zombies

keys
  arrows, tab, click   choose a fish       /      find by name
  k                    hook it (asks the process to quit)
  K                    send the shark (ends it immediately, unsaved work is lost)
  l  list    s  sort    n  names    f  feed    space  pause    q  quit";

enum Ask { Kill(Id, bool), Stop }
enum Tell { Table(Vec<procs::Proc>, procs::Vitals), Refused(Id, No) }

struct Opts { demo: bool, every: f32, fps: f32, truecolor: bool, record: Option<(usize, usize, f32, String)> }

fn main() {
    let mut o = Opts { demo: false, every: 1.0, fps: 24.0, truecolor: supports_truecolor(), record: None };
    let mut list = false;
    let mut args = std::env::args().skip(1);
    let num = |a: Option<String>, what: &str| -> f32 { a.and_then(|v| v.parse().ok()).filter(|v: &f32| v.is_finite()).unwrap_or_else(|| fail(&format!("{what} needs a number"))) };
    while let Some(a) = args.next() {
        match a.as_str() {
            "--demo" => o.demo = true,
            "--every" => o.every = num(args.next(), "--every").clamp(0.25, 60.0),
            "--fps" => o.fps = num(args.next(), "--fps").clamp(5.0, 60.0),
            "--256" => o.truecolor = false,
            "--truecolor" => o.truecolor = true,
            "--list" => list = true,
            // for making the README: --record 120x36 14 "2:tab 4:k 4.6:y"
            "--record" => {
                let size = args.next().unwrap_or_default();
                let (w, h) = size.split_once('x').and_then(|(w, h)| Some((w.parse().ok()?, h.parse().ok()?))).unwrap_or_else(|| fail("--record needs a size like 120x36"));
                o.record = Some((w, h, num(args.next(), "--record"), args.next().unwrap_or_default()));
            }
            "-h" | "--help" => return println!("{HELP}"),
            "-V" | "--version" => return println!("topfeeder {}", env!("CARGO_PKG_VERSION")),
            _ => fail(&format!("I don't know {a}. Try --help.")),
        }
    }
    let mut source: Box<dyn Source + Send> = if o.demo { Box::new(Demo::new()) } else { Box::new(Real::new().unwrap_or_else(|e| fail(&format!("can't read the process table: {e}")))) };
    if list { return print_list(&mut *source); }
    if let Some((w, h, secs, keys)) = &o.record { return record(&mut *source, &o, *w, *h, *secs, keys); }
    if !io::stdout().is_terminal() { fail("needs a terminal to draw in. Use --list for plain text."); }
    if let Err(e) = run(source, &o) { fail(&format!("terminal trouble: {e}")); }
}

fn fail(m: &str) -> ! { let _ = writeln!(io::stderr(), "topfeeder: {m}"); std::process::exit(2) }

fn supports_truecolor() -> bool {
    let v = |k: &str| std::env::var(k).unwrap_or_default();
    matches!(v("COLORTERM").as_str(), "truecolor" | "24bit") || !v("WT_SESSION").is_empty() || cfg!(windows)
        || matches!(v("TERM_PROGRAM").as_str(), "iTerm.app" | "WezTerm" | "vscode" | "ghostty" | "Hyper" | "WarpTerminal") || ["kitty", "ghostty", "direct", "alacritty", "foot"].iter().any(|t| v("TERM").contains(t))
}

fn print_list(s: &mut dyn Source) {
    s.poll();
    std::thread::sleep(Duration::from_millis(300));
    let (mut p, v) = s.poll();
    p.sort_by(|a, b| b.mem.cmp(&a.mem));
    println!("{:>8}  {:>6}  {:>9}  name", "pid", "cpu %", "memory");
    let out = io::stdout();
    let mut out = out.lock();
    for p in &p { if writeln!(out, "{:>8}  {:>6.1}  {:>9}  {}", p.id.pid, p.cpu, ui::bytes(p.mem), p.name).is_err() { return; } }
    let _ = writeln!(out, "{} processes, memory {} of {}", p.len(), ui::bytes(v.mem_used), ui::bytes(v.mem_total));
}

/// Puts the terminal back the way it was, even if we crash.
struct Screen;
impl Screen {
    fn open() -> io::Result<Screen> {
        terminal::enable_raw_mode()?;
        execute!(io::stdout(), terminal::EnterAlternateScreen, event::EnableMouseCapture, cursor::Hide, terminal::SetTitle("topfeeder"))?;
        let old = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |i| { Screen::close(); old(i); }));
        Ok(Screen)
    }
    fn close() { let _ = execute!(io::stdout(), event::DisableMouseCapture, terminal::LeaveAlternateScreen, cursor::Show, crossterm::style::ResetColor); let _ = terminal::disable_raw_mode(); }
}
impl Drop for Screen { fn drop(&mut self) { Screen::close(); } }

/// Being told to stop shouldn't leave the terminal in a mess. And if the terminal has stalled or
/// vanished, the main loop never comes round to look, so something else has to keep an eye on it.
fn stop_signals() -> io::Result<Arc<AtomicBool>> {
    let flag = Arc::new(AtomicBool::new(false));
    #[cfg(unix)]
    {
        for s in [signal_hook::consts::SIGTERM, signal_hook::consts::SIGINT, signal_hook::consts::SIGHUP] { signal_hook::flag::register(s, flag.clone())?; }
        let told = flag.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_millis(1500));
            if told.load(Ordering::Relaxed) { std::thread::sleep(Duration::from_secs(1)); std::process::exit(1); }
            // a terminal can go away without anybody telling us, for instance when a program that made it crashes
            let mut p = libc::pollfd { fd: 1, events: 0, revents: 0 };
            if unsafe { libc::poll(&mut p, 1, 0) } > 0 && p.revents & (libc::POLLHUP | libc::POLLERR | libc::POLLNVAL) != 0 { std::process::exit(1); }
        });
    }
    Ok(flag)
}

fn run(mut source: Box<dyn Source + Send>, o: &Opts) -> io::Result<()> {
    // looking at the process table can take a while, so it happens on its own thread
    let (ask, asked) = mpsc::channel::<Ask>();
    let (tell, told) = mpsc::channel::<Tell>();
    let every = Duration::from_secs_f32(o.every);
    let first = source.poll();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(250));
        let mut curious = Instant::now();        // until then, look often
        loop {
            let (p, v) = source.poll();
            if tell.send(Tell::Table(p, v)).is_err() { return; }
            let mut next = Instant::now() + every;
            if Instant::now() < curious { next = next.min(Instant::now() + Duration::from_millis(400)); }
            loop {
                match asked.recv_timeout(next.saturating_duration_since(Instant::now())) {
                    Ok(Ask::Kill(id, force)) => {
                        if let Err(e) = source.kill(id, force) { let _ = tell.send(Tell::Refused(id, e)); }
                        // did it work? The tank gives up after six seconds, so don't leave it guessing
                        curious = Instant::now() + Duration::from_secs(8);
                        next = next.min(Instant::now() + Duration::from_millis(250));
                    }
                    Ok(Ask::Stop) | Err(mpsc::RecvTimeoutError::Disconnected) => return,
                    Err(mpsc::RecvTimeoutError::Timeout) => break,
                }
            }
        }
    });

    let told_to_stop = stop_signals()?;
    let _screen = Screen::open()?;
    let (mut w, mut h) = { let (w, h) = terminal::size()?; (w as usize, h as usize) };
    let mut canvas = Canvas::new(w, h, o.truecolor);
    let mut app = App::new(w, h);
    app.table(first.0, first.1);
    let frame = Duration::from_secs_f32(1.0 / o.fps);
    let mut last = Instant::now();
    let mut buf = String::new();
    loop {
        while event::poll(frame.saturating_sub(last.elapsed()))? {
            match event::read()? {
                Term::Key(k) if k.kind != KeyEventKind::Release => if let Some(k) = translate(k) { app.key(k); },
                Term::Mouse(m) => match m.kind { MouseEventKind::Down(MouseButton::Left) => app.click(m.column, m.row), MouseEventKind::Moved => app.hover(m.column, m.row), MouseEventKind::ScrollDown => app.scroll(1), MouseEventKind::ScrollUp => app.scroll(-1), _ => {} },
                Term::Resize(nw, nh) => { w = nw as usize; h = nh as usize; canvas = Canvas::new(w, h, o.truecolor); app.resize(w, h); execute!(io::stdout(), terminal::Clear(terminal::ClearType::All))?; }
                _ => {}
            }
            if app.quit { let _ = ask.send(Ask::Stop); return Ok(()); }
        }
        if told_to_stop.load(Ordering::Relaxed) { let _ = ask.send(Ask::Stop); return Ok(()); }
        while let Ok(m) = told.try_recv() { match m { Tell::Table(p, v) => app.table(p, v), Tell::Refused(id, why) => app.refused(id, why) } }
        let dt = last.elapsed().as_secs_f32().min(0.1);
        last = Instant::now();
        for (id, force) in app.step(dt) { let _ = ask.send(Ask::Kill(id, force)); }
        app.paint(&mut canvas);
        buf.clear();
        buf.push_str("\x1b[?2026h");
        let empty = buf.len();
        canvas.diff(&mut buf);
        if buf.len() > empty { buf.push_str("\x1b[?2026l"); let mut out = io::stdout().lock(); out.write_all(buf.as_bytes())?; out.flush()?; }
    }
}

/// Plays a scripted session without a terminal and writes the frames to stdout,
/// each as "FRAME <bytes>\n" followed by the escape codes.
fn record(source: &mut dyn Source, o: &Opts, w: usize, h: usize, secs: f32, keys: &str) {
    let mut script: Vec<(f32, String)> = keys.split_whitespace().filter_map(|k| { let (t, k) = k.split_once(':')?; Some((t.parse().ok()?, k.to_string())) }).collect();
    let mut canvas = Canvas::new(w, h, true);
    let mut app = App::new(w, h);
    let (p, v) = source.poll();
    app.table(p, v);
    for _ in 0..300 { app.step(1.0 / 30.0); }        // let the schools find each other
    let dt = 1.0 / o.fps;
    let (mut t, mut next) = (0.0, 0.0);
    let mut out = io::stdout().lock();
    while t < secs {
        if t >= next { let (p, v) = source.poll(); app.table(p, v); next += o.every; }
        while script.first().is_some_and(|s| s.0 <= t) { app.key(parse_key(&script.remove(0).1)); }
        for (id, force) in app.step(dt) { if let Err(e) = source.kill(id, force) { app.refused(id, e); } }
        app.paint(&mut canvas);
        let mut s = String::new();
        canvas.diff(&mut s);
        if out.write_all(format!("FRAME {}\n{s}", s.len()).as_bytes()).is_err() { return; }
        t += dt;
    }
}

fn translate(k: KeyEvent) -> Option<Key> {
    Some(match k.code {
        KeyCode::Char('c') if k.modifiers.contains(KeyModifiers::CONTROL) => Key::Stop,
        KeyCode::Char(c) => Key::Char(c),
        KeyCode::Tab | KeyCode::Down | KeyCode::Right => Key::Next,
        KeyCode::BackTab | KeyCode::Up | KeyCode::Left => Key::Prev,
        KeyCode::Enter => Key::Enter,
        KeyCode::Esc => Key::Esc,
        KeyCode::Backspace => Key::Backspace,
        _ => return None,
    })
}

fn parse_key(k: &str) -> Key {
    match k { "tab" => Key::Next, "enter" => Key::Enter, "esc" => Key::Esc, "space" => Key::Char(' '), _ => Key::Char(k.chars().next().unwrap_or(' ')) }
}
