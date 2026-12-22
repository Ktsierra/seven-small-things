//! Words on top of the water: vitals, name tags, the list, and questions before anything dies.
use crate::canvas::{clip, width, Canvas, Rgb};
use crate::fish::Kind;
use crate::procs::{Id, No, Proc, Vitals};
use crate::tank::{Event, State, Tank};

const TEXT: Rgb = Rgb::hex(0xeef7fb);
const SOFT: Rgb = Rgb::hex(0x9fb6c6);
const GOLD: Rgb = Rgb::hex(0xffd75e);
const PANEL: Rgb = Rgb::hex(0x0f1c2e);
const RED: Rgb = Rgb::hex(0xff7a5c);

/// What somebody pressed.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Key { Char(char), Next, Prev, Enter, Esc, Backspace, Stop }

pub struct App {
    pub quit: bool,
    tank: Tank,
    cols: usize, rows: usize,
    chosen: Option<Id>, pointed: Option<Id>,
    list: bool, by_cpu: bool, names: bool, paused: bool,
    finding: bool, query: String,
    /// Who, whether by force, and the name they had when we asked.
    asking: Option<(Id, bool, String)>,
    note: (String, f32),
    last_kill: Option<String>,
}

pub fn bytes(n: u64) -> String {
    let (k, m, g) = (1u64 << 10, 1u64 << 20, 1u64 << 30);
    if n >= 10 * g { format!("{} GB", n / g) } else if n >= g { format!("{:.1} GB", n as f64 / g as f64) } else if n >= m { format!("{} MB", n / m) } else { format!("{} KB", n / k) }
}
pub fn span(s: u64) -> String {
    match s { 0..=59 => format!("{s}s"), 60..=3599 => format!("{}m", s / 60), 3600..=86_399 => format!("{}h {}m", s / 3600, s % 3600 / 60), _ => format!("{}d {}h", s / 86_400, s % 86_400 / 3600) }
}
fn pad(s: &str, n: usize) -> String { let s = clip(s, n); let k = n.saturating_sub(width(&s)); s + &" ".repeat(k) }

impl App {
    pub fn new(cols: usize, rows: usize) -> App {
        App { quit: false, tank: Tank::new(cols, rows * 2), cols, rows, chosen: None, pointed: None, list: false, by_cpu: true, names: true, paused: false, finding: false, query: String::new(), asking: None, note: (String::new(), 0.0), last_kill: None }
    }
    pub fn resize(&mut self, c: usize, r: usize) { self.cols = c; self.rows = r; self.tank.resize(c.max(1), r.max(1) * 2); }
    pub fn table(&mut self, p: Vec<Proc>, v: Vitals) {
        for e in self.tank.update(p, v) {
            match e {
                Event::Left(n) if self.last_kill.as_ref() == Some(&n) => { self.last_kill = None; self.say(format!("{n} is gone.")); }
                Event::Skeleton(n) => { self.last_kill = None; self.say(format!("{n} ended, but its parent hasn't noticed yet. That's its skeleton.")); }
                _ => {}
            }
        }
        if self.chosen.is_some_and(|p| self.tank.find(p).is_none()) { self.chosen = None; }
        // a question about something that has left, or become something else, isn't the same question
        if self.asking.as_ref().is_some_and(|(id, _, name)| self.tank.find(*id).is_none_or(|f| f.p.name != *name)) { self.asking = None; self.say("It left before you answered."); }
    }
    pub fn refused(&mut self, id: Id, why: No) {
        // if it has already gone, the next look at the process table will say so
        if let No::Because(why) = why { self.last_kill = None; self.tank.let_go(id); self.say(why); }
    }
    fn say(&mut self, s: impl Into<String>) { self.note = (s.into(), 4.5); }

    /// Returns processes to end, and whether to be forceful about it.
    pub fn step(&mut self, dt: f32) -> Vec<(Id, bool)> {
        self.note.1 -= dt;
        if self.paused { return vec![]; }
        let mut out = vec![];
        for e in self.tank.step(dt) {
            match e {
                Event::Terminate(p) => out.push((p, false)),
                Event::Destroy(p) => out.push((p, true)),
                Event::Slipped(n) => { self.last_kill = None; self.say(format!("{n} got away. It is still running.")); }
                Event::Left(_) | Event::Skeleton(_) => {}
            }
        }
        out
    }

    fn matches(&self, p: &Proc) -> bool { self.query.is_empty() || p.name.to_lowercase().contains(&self.query.to_lowercase()) }
    fn ranked(&self) -> Vec<&Proc> {
        let mut v: Vec<&Proc> = self.tank.fish.iter().filter(|f| !matches!(f.state, State::Dead | State::Reeled) && self.matches(&f.p)).map(|f| &f.p).collect();
        if self.by_cpu { v.sort_by(|a, b| b.cpu.total_cmp(&a.cpu).then(b.mem.cmp(&a.mem)).then(a.id.cmp(&b.id))); } else { v.sort_by(|a, b| b.mem.cmp(&a.mem).then(a.id.cmp(&b.id))); }
        v
    }
    pub fn scroll(&mut self, by: i32) {
        let r = self.ranked();
        if r.is_empty() { return; }
        let at = self.chosen.and_then(|c| r.iter().position(|p| p.id == c));
        let i = match at { None => 0, Some(i) => (i as i32 + by).rem_euclid(r.len() as i32) as usize };
        self.chosen = Some(r[i].id);
    }
    pub fn click(&mut self, c: u16, r: u16) {
        if self.asking.is_some() { return; }
        if self.list && c as usize >= self.cols.saturating_sub(self.panel()) {
            let (from, n) = self.window();
            let i = (r as usize).saturating_sub(3);
            if r >= 3 && i < n { let id = self.ranked().get(from + i).map(|p| p.id); if id.is_some() { self.chosen = id; } }
            return;
        }
        self.chosen = self.tank.nearest(c as f32 + 0.5, r as f32 * 2.0 + 1.0);
    }
    pub fn hover(&mut self, c: u16, r: u16) { self.pointed = self.tank.nearest(c as f32 + 0.5, r as f32 * 2.0 + 1.0); }

    pub fn key(&mut self, k: Key) {
        if k == Key::Stop { self.quit = true; return; }
        if let Some((id, force, name)) = self.asking.take() {
            if let Key::Char('y' | 'Y') = k {
                let ok = if force { self.tank.release_shark(id) } else { self.tank.cast(id) };
                if ok { self.last_kill = Some(name); }
            }
            return;
        }
        if self.finding {
            match k {
                Key::Esc => { self.finding = false; self.query.clear(); }
                Key::Enter => { self.finding = false; let first = self.ranked().first().map(|p| p.id); if !self.query.is_empty() { self.chosen = first; } }
                Key::Backspace => { self.query.pop(); }
                Key::Char(c) => self.query.push(c),
                _ => {}
            }
            return;
        }
        match k {
            Key::Char('q') => self.quit = true,
            Key::Esc => { if self.chosen.is_some() { self.chosen = None; } else { self.query.clear(); } }
            Key::Next | Key::Char('j') => self.scroll(1),
            Key::Prev => self.scroll(-1),
            Key::Char('/') => { self.finding = true; self.query.clear(); }
            Key::Char('l') => self.list = !self.list,
            Key::Char('s') => { self.by_cpu = !self.by_cpu; self.say(if self.by_cpu { "Sorted by CPU." } else { "Sorted by memory." }); }
            Key::Char('n') => self.names = !self.names,
            Key::Char('f') => { self.tank.feed(); }
            Key::Char(' ') => { self.paused = !self.paused; self.say(if self.paused { "Paused. Space to carry on." } else { "" }); }
            Key::Char(c @ ('k' | 'K')) => match self.chosen {
                None => self.say("Choose a fish first: click one, or press tab."),
                Some(_) if self.tank.busy() => self.say("One at a time."),
                Some(id) => if let Some(f) = self.tank.find(id) { self.asking = Some((id, c == 'K', f.p.name.clone())); },
            },
            _ => {}
        }
    }

    fn panel(&self) -> usize { 46.min(self.cols) }
    fn window(&self) -> (usize, usize) {
        let n = self.rows.saturating_sub(5);
        let at = self.chosen.and_then(|c| self.ranked().iter().position(|p| p.id == c)).unwrap_or(0);
        (at.saturating_sub(n * 2 / 3).min(self.ranked().len().saturating_sub(n)), n)
    }

    pub fn paint(&self, c: &mut Canvas) {
        c.clear_text();
        self.tank.paint(c, &|p| self.matches(p), self.chosen);
        let v = &self.tank.vitals;
        let live = self.tank.fish.iter().filter(|f| !matches!(f.state, State::Dead | State::Reeled)).count();

        // the strip of air at the top
        let cpu = format!("CPU {:.0}%", v.cpu);
        let mem = format!("Memory {} of {}", bytes(v.mem_used), bytes(v.mem_total));
        let mut x = 2;
        for (s, col, bold) in [(v.host.as_str(), TEXT, true), (&format!("{live} processes"), SOFT, false), (&cpu, if v.cpu > 80.0 { RED } else { SOFT }, false), (&mem, SOFT, false), (&format!("up {}", span(v.uptime)), SOFT, false)] {
            let n = width(s) as i32;
            if n == 0 { continue; }
            if x + n < self.cols as i32 - 1 { c.print(x, 0, s, col, None, bold); }
            x += n + 3;
        }
        // name tags: whoever is chosen, whoever is under the mouse, and the busiest few
        let mut tags: Vec<(Id, bool)> = vec![];
        if let Some(p) = self.chosen { tags.push((p, true)); }
        if let Some(p) = self.pointed { if self.chosen != Some(p) { tags.push((p, false)); } }
        if self.names {
            let mut big: Vec<_> = self.tank.fish.iter().filter(|f| f.state == State::Swim && f.kind != Kind::Krill && self.matches(&f.p)).collect();
            big.sort_by(|a, b| (b.len + b.cpu * 0.3).total_cmp(&(a.len + a.cpu * 0.3)));
            let mut seen = vec![];
            for f in big { if seen.len() >= (self.cols / 12).min(12) { break; } if seen.contains(&&f.p.name) { continue; } seen.push(&f.p.name); if !tags.iter().any(|t| t.0 == f.p.id) { tags.push((f.p.id, false)); } }
        }
        let mut used: Vec<(i32, i32, i32)> = vec![];
        for (id, strong) in tags {
            let Some(f) = self.tank.find(id).filter(|f| f.state != State::Eaten) else { continue };
            let s = if strong { format!(" {} ", f.p.name) } else { f.p.name.clone() };
            let n = width(&s) as i32;
            let col = (f.x as i32 - n / 2).clamp(0, (self.cols as i32 - n).max(0));
            let mut row = ((f.y - f.len * 0.3) / 2.0) as i32 - 1;
            if row * 2 < self.tank.surface() as i32 + 1 { row = ((f.y + f.len * 0.3) / 2.0) as i32 + 1; }
            if !strong && used.iter().any(|&(r, a, b)| r == row && col < b + 1 && col + n > a - 1) { continue; }
            used.push((row, col, col + n));
            if strong { c.print(col, row, &s, PANEL, Some(GOLD), true); } else { c.print(col, row, &s, TEXT.mix(self.tank.water(f.y), 0.12), None, false); }
        }
        if let Some(f) = self.chosen.and_then(|p| self.tank.find(p)).filter(|f| f.state != State::Eaten) { self.card(c, &f.p, f.kind); }
        if self.list { self.side(c); }
        self.foot(c);
        if let Some((id, force, _)) = &self.asking { if let Some(f) = self.tank.find(*id) { self.ask(c, &f.p, *force); } }
    }

    fn card(&self, c: &mut Canvas, p: &Proc, k: Kind) {
        let w = 44.min(self.cols.saturating_sub(2));
        if self.rows < 14 || w < 24 { return; }
        let about = match k {
            Kind::Shell => "A shell, so it lives in one.", Kind::Crab => "A crab. It was written in Rust, or it writes Rust.", Kind::Eel => "Python. Close enough.", Kind::Whale => "Carries containers.", Kind::Jelly => "Looks small, takes up a lot of water.",
            Kind::Octopus => "Has a hand in everything.", Kind::Turtle => "Was here first. Holds everything up.", Kind::Bones => "A zombie: finished, waiting for its parent to notice.", Kind::Krill => "Too small to have a species.", _ => "",
        };
        let cmd = if p.cmd.is_empty() { "no command line".to_string() } else { p.cmd.clone() };
        let mut rows = vec![(format!("{}  {}", p.name, p.id.pid), GOLD, true), (format!("CPU {:.1}%   memory {}   up {}", p.cpu, bytes(p.mem), span(p.age)), TEXT, false), (cmd, SOFT, false)];
        if !about.is_empty() { rows.push((about.into(), SOFT, false)); }
        let top = self.rows as i32 - 3 - rows.len() as i32;
        for (i, (s, col, b)) in rows.iter().enumerate() { c.print(1, top + i as i32, &format!(" {} ", pad(s, w - 2)), *col, Some(PANEL), *b); }
    }

    fn side(&self, c: &mut Canvas) {
        let w = self.panel();
        let x = (self.cols - w) as i32;
        let r = self.ranked();
        let (from, n) = self.window();
        let nw = w.saturating_sub(29);
        for y in 1..self.rows.saturating_sub(1) { c.print(x, y as i32, &" ".repeat(w), TEXT, Some(PANEL), false); }
        c.print(x + 1, 1, &format!("{:<nw$} {:>7} {:>7} {:>9}", "Name", "Pid", if self.by_cpu { "CPU ▼" } else { "CPU" }, if self.by_cpu { "Memory" } else { "Memory ▼" }), SOFT, Some(PANEL), true);
        for (i, p) in r.iter().skip(from).take(n).enumerate() {
            let on = self.chosen == Some(p.id);
            let s = format!(" {} {:>7} {:>6.1}% {:>9} ", pad(&p.name, nw), p.id.pid, p.cpu, bytes(p.mem));
            c.print(x, 3 + i as i32, &clip(&s, w), if on { PANEL } else if p.cpu > 85.0 { RED } else { TEXT }, Some(if on { GOLD } else { PANEL }), on);
        }
    }

    fn foot(&self, c: &mut Canvas) {
        let y = self.rows as i32 - 1;
        let dark = Rgb::hex(0x4a3517);
        if self.finding { let s = format!(" Find: {}▏  enter to choose, esc to stop ", self.query); c.print(1, y, &s, PANEL, Some(GOLD), true); }
        else if self.note.1 > 0.0 && !self.note.0.is_empty() { c.print(1, y, &format!(" {} ", self.note.0), PANEL, Some(GOLD), true); }
        else {
            let mut x = 2;
            for (k, what) in [("tab", "choose"), ("k", "hook"), ("K", "shark"), ("/", "find"), ("l", "list"), ("s", "sort"), ("f", "feed"), ("n", "names"), ("q", "quit")] {
                let n = (k.len() + what.len() + 1) as i32;
                if x + n > self.cols as i32 { break; }
                c.print(x, y, k, dark, None, true); c.print(x + k.len() as i32 + 1, y, what, dark, None, false);
                x += n + 3;
            }
            if !self.query.is_empty() { c.print(x, y, &format!("showing “{}”, esc to clear", self.query), dark, None, true); }
        }
    }

    fn ask(&self, c: &mut Canvas, p: &Proc, force: bool) {
        let rows = if force { [format!("Send the shark after {} ({})?", clip(&p.name, 20), p.id.pid), "It ends immediately. Unsaved work is lost.".into(), "y  release it      any other key  keep it caged".into()] }
        else { [format!("Hook {} ({})?", clip(&p.name, 24), p.id.pid), if cfg!(windows) { "Windows ends it immediately. Unsaved work is lost.".into() } else { "It is asked to quit and can save its work first.".into() }, "y  cast the line   any other key  leave it alone".into()] };
        let w = rows.iter().map(|r| width(r)).max().unwrap() + 4;
        let (x, y) = ((self.cols as i32 - w as i32) / 2, self.rows as i32 / 2 - 3);
        let bg = Rgb::hex(0xfff6dc);
        for i in 0..5 { c.print(x, y + i, &" ".repeat(w), PANEL, Some(bg), false); }
        for (i, r) in rows.iter().enumerate() { c.print(x + 2, y + 1 + i as i32, r, if i == 2 { Rgb::hex(0x8a5a14) } else { PANEL }, Some(bg), i == 0); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::procs::{Demo, Source};
    fn key(a: &mut App, c: char) { a.key(Key::Char(c)); }
    fn app() -> (App, Demo) { let mut a = App::new(120, 36); let mut d = Demo::new(); let (p, v) = d.poll(); a.table(p, v); (a, d) }
    fn choose(a: &mut App, name: &str) { key(a, '/'); for c in name.chars() { key(a, c); } a.key(Key::Enter); }
    fn wait(a: &mut App, secs: f32) -> Vec<(Id, bool)> { (0..(secs * 30.0) as i32).flat_map(|_| a.step(1.0 / 30.0)).collect() }

    #[test]
    fn nothing_dies_without_a_yes() {
        let (mut a, _) = app();
        key(&mut a, 'k'); key(&mut a, 'y');
        assert!(wait(&mut a, 10.0).is_empty(), "nothing was chosen");
        choose(&mut a, "slack");
        for no in ['n', ' ', 'k', 'q'] { key(&mut a, 'k'); key(&mut a, no); }
        assert!(!a.quit);
        assert!(wait(&mut a, 10.0).is_empty());
    }
    #[test]
    fn hook_and_shark_send_the_right_signal() {
        for (k, force) in [('k', false), ('K', true)] {
            let (mut a, _) = app();
            choose(&mut a, "spotify");
            let id = a.chosen.unwrap();
            key(&mut a, k); key(&mut a, 'y');
            assert_eq!(wait(&mut a, 13.0), vec![(id, force)]);
        }
    }
    #[test]
    fn a_question_is_about_one_process_only() {
        let (mut a, mut d) = app();
        choose(&mut a, "spotify");
        let old = a.chosen.unwrap();
        key(&mut a, 'K');
        assert!(a.asking.is_some());
        let (mut p, v) = d.poll();
        let q = p.iter_mut().find(|p| p.id == old).unwrap();
        q.id.born += 5; q.name = "innocent".into();
        a.table(p, v);
        assert!(a.asking.is_none(), "still asking, about somebody else");
        key(&mut a, 'y');
        assert!(wait(&mut a, 13.0).is_empty());
    }
    #[test]
    fn names_in_any_script_line_up() {
        let (mut a, mut d) = app();
        let (mut p, v) = d.poll();
        for (i, n) in ["日本語プロセス", "🐟🐟🐟🐟🐟🐟🐟🐟🐟🐟🐟🐟", "e\u{301}te\u{301}", "\u{1b}[31mred", "नमस्ते"].iter().enumerate() { p[i].name = n.to_string(); p[i].cmd = n.repeat(9); p[i].cpu = 900.0; }
        a.table(p, v); a.list = true;
        for _ in 0..5 {
            a.scroll(1); a.step(0.03);
            let mut c = Canvas::new(120, 36, true); a.paint(&mut c);
            for r in 0..36 {
                let (mut n, mut x) = (0, 0);
                while x < 120 { let ch = c.cell(x, r).ch; let w = width(&ch.to_string()).max(1); assert!(ch != '\0' && !ch.is_control(), "half a character at {x},{r}"); n += w; x += w; }
                assert_eq!(n, 120, "row {r} is {n} wide");
            }
            // the list's right edge is straight
            for r in (1..35).filter(|&r| c.cell(119, r).bg != [255, 215, 94]) { assert_eq!(c.cell(119, r).bg, c.cell(119, 1).bg, "row {r}"); }
        }
    }
    #[test]
    fn find_narrows_the_list() {
        let (mut a, _) = app();
        choose(&mut a, "POST");
        assert_eq!(a.ranked().len(), 7);
        assert!(a.ranked().iter().all(|p| p.name == "postgres"));
    }
    #[test]
    fn it_paints_at_any_size() {
        for (w, h) in [(1, 1), (10, 3), (46, 12), (80, 24), (300, 90)] {
            let mut a = App::new(w, h); let (p, v) = Demo::new().poll(); a.table(p, v); a.list = true; a.scroll(1); key(&mut a, 'k'); a.step(0.03);
            let mut c = Canvas::new(w, h, true); a.paint(&mut c); let mut s = String::new(); c.diff(&mut s); assert!(!s.is_empty());
        }
    }
    #[test]
    fn numbers_read_like_a_person_wrote_them() {
        assert_eq!(bytes(512 << 10), "512 KB"); assert_eq!(bytes(1536 << 20), "1.5 GB"); assert_eq!(bytes(16 << 30), "16 GB");
        assert_eq!(span(42), "42s"); assert_eq!(span(3700), "1h 1m"); assert_eq!(span(200_000), "2d 7h");
    }
}
