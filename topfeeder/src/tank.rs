//! The water and everything that happens in it. No terminal and no process table here:
//! it takes lists of processes, moves fish, and says which process the hook or shark reached.
use crate::canvas::{Canvas, Rgb};
use crate::fish::{self, Kind, Pose};
use crate::procs::{Id, Proc, Rng, Vitals};
use std::collections::HashMap;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum State { Swim, Hooked, Doomed, Eaten, Dead, Reeled }

pub struct Fish {
    pub p: Proc,
    pub kind: Kind,
    pub x: f32, pub y: f32, pub vx: f32, pub vy: f32,
    pub face: f32, pub len: f32, pub cpu: f32,
    pub state: State, pub clock: f32,
    goal: f32, t: f32, seed: u32, school: u32, depth: f32, home: f32, wander: f32,
}

struct Bubble { x: f32, y: f32, r: f32, t: f32 }
struct Crumb { x: f32, y: f32, t: f32 }
struct Hook { id: Id, x: f32, y: f32, caught: bool, wait: f32 }
struct Shark { id: Id, x: f32, y: f32, vx: f32, vy: f32, face: f32, t: f32, fed: bool, mouth: f32 }

/// Something the main loop has to act on.
#[derive(Debug, PartialEq)]
pub enum Event { Terminate(Id), Destroy(Id), Slipped(String), Left(String), Skeleton(String) }

pub struct Tank {
    pub w: f32, pub h: f32,
    pub fish: Vec<Fish>,
    pub vitals: Vitals,
    pub level: f32,
    pub time: f32,
    cpu: f32,
    bubbles: Vec<Bubble>, crumbs: Vec<Crumb>, hook: Option<Hook>, shark: Option<Shark>,
    rng: Rng,
    first: bool,
    crowd: f32,
}

const AIR: f32 = 5.0;
const SAND: f32 = 7.0;

impl Tank {
    pub fn new(w: usize, h: usize) -> Tank {
        Tank { w: w as f32, h: h as f32, fish: vec![], vitals: Vitals::default(), level: 0.55, time: 0.0, cpu: 0.0, bubbles: vec![], crumbs: vec![], hook: None, shark: None, rng: Rng(0x9e37_79b9_7f4a_7c15), first: true, crowd: 1.0 }
    }
    pub fn resize(&mut self, w: usize, h: usize) {
        let (kx, ky) = (w as f32 / self.w, h as f32 / self.h);
        for f in &mut self.fish { f.x *= kx; f.y *= ky; }
        self.w = w as f32; self.h = h as f32;
    }
    /// The water line. A full tank is a full memory.
    pub fn surface(&self) -> f32 { let floor = self.h - SAND; AIR + (1.0 - self.level) * (floor - AIR) * 0.4 }
    fn floor(&self) -> f32 { self.h - SAND }

    pub fn update(&mut self, list: Vec<Proc>, v: Vitals) -> Vec<Event> {
        let mut out = vec![];
        self.vitals = v;
        let mut fresh: HashMap<Id, Proc> = list.into_iter().map(|p| (p.id, p)).collect();
        for f in &mut self.fish {
            if matches!(f.state, State::Dead | State::Reeled) { continue; }
            match fresh.remove(&f.p.id) {
                Some(p) => {
                    let ended = p.zombie && !f.p.zombie;
                    f.p = p;
                    // a program can grow up, shrink, or turn into another one. The margin stops
                    // something hovering around the line from changing back and forth
                    let mem = if f.kind == Kind::Krill { f.p.mem / 6 * 5 } else { f.p.mem / 4 * 5 };
                    f.kind = fish::species(&f.p.name, mem, f.p.zombie);
                    if ended {
                        // it ended, but its parent hasn't collected it yet
                        if matches!(f.state, State::Hooked | State::Doomed | State::Eaten) { f.state = State::Swim; out.push(Event::Skeleton(f.p.name.clone())); }
                        if self.hook.as_ref().is_some_and(|h| h.id == f.p.id) { self.hook = None; }
                    }
                }
                None => {
                    // gone: a caught fish is reeled in, the rest float up
                    let caught = self.hook.as_ref().is_some_and(|h| h.id == f.p.id && h.caught);
                    if f.state == State::Eaten { f.state = State::Dead; f.clock = 99.0; }
                    else { f.state = if caught { State::Reeled } else { State::Dead }; f.clock = 0.0; }
                    out.push(Event::Left(f.p.name.clone()));
                }
            }
        }
        for (_, p) in { let mut v: Vec<_> = fresh.into_iter().collect(); v.sort_by_key(|x| x.0); v } { self.add(p); }
        // if everyone at full size would fill the tank, everyone shrinks
        let area: f32 = self.fish.iter().filter(|f| f.kind != Kind::Krill).map(|f| fish::length(f.p.mem, f.kind).powi(2) * 0.36).sum();
        self.crowd = ((self.w * (self.floor() - self.surface()) * 0.27) / area.max(1.0)).sqrt().clamp(0.34, 1.35);
        for f in &mut self.fish { f.goal = if f.kind == Kind::Krill { 3.0 } else { (fish::length(f.p.mem, f.kind) * self.crowd).min(self.w * 0.42).max(4.5) }; }
        if self.first { for f in &mut self.fish { f.len = f.goal; } }
        self.first = false;
        out
    }

    fn add(&mut self, p: Proc) {
        let kind = fish::species(&p.name, p.mem, p.zombie);
        let (top, floor) = (self.surface(), self.floor());
        let school = fish::hash(&p.name);
        let seed = school;
        let home = 0.12 + 0.76 * ((school >> 9) & 255) as f32 / 255.0;
        let x = self.rng.range(4.0, (self.w - 4.0).max(5.0));
        // whoever was here before we looked is already swimming; newcomers dive in
        let y = if self.first { self.rng.range(top + 4.0, floor - 2.0) } else { top - 3.0 };
        if !self.first { for _ in 0..5 { let bx = x + self.rng.range(-2.0, 2.0); let r = self.rng.range(0.3, 1.0); self.bubbles.push(Bubble { x: bx, y: top + 4.0, r, t: 0.0 }); } }
        let dir = if self.rng.f() < 0.5 { -1.0 } else { 1.0 };
        let t = self.rng.range(0.0, 9.0);
        let depth = self.rng.f().powi(2);
        let vy = if self.first { 0.0 } else { 14.0 };
        self.fish.push(Fish { cpu: p.cpu, p, kind, x, y, vx: dir * 4.0, vy, face: dir, len: 3.0, state: State::Swim, clock: 0.0, goal: 6.0, t, seed, school, depth, home, wander: t });
    }

    pub fn find(&self, id: Id) -> Option<&Fish> { self.fish.iter().find(|f| f.p.id == id && !matches!(f.state, State::Dead | State::Reeled)) }
    pub fn nearest(&self, x: f32, y: f32) -> Option<Id> {
        self.fish.iter().filter(|f| !matches!(f.state, State::Dead | State::Reeled | State::Eaten)).map(|f| { let k = (f.len * 0.5).max(2.0); (((f.x - x) / k).powi(2) + ((f.y - y) / (k * 0.6)).powi(2), f.p.id) }).filter(|d| d.0 < 2.2).min_by(|a, b| a.0.total_cmp(&b.0)).map(|d| d.1)
    }
    pub fn busy(&self) -> bool { self.hook.is_some() || self.shark.is_some() }
    pub fn feed(&mut self) { let c = self.rng.range(self.w * 0.2, self.w * 0.8); let y = self.surface(); for _ in 0..16 { let x = c + self.rng.range(-9.0, 9.0); self.crumbs.push(Crumb { x, y, t: 0.0 }); } }
    pub fn cast(&mut self, id: Id) -> bool {
        if self.busy() { return false; }
        let Some(f) = self.find(id) else { return false };
        self.hook = Some(Hook { id, x: f.x, y: 0.0, caught: false, wait: 0.0 });
        true
    }
    pub fn release_shark(&mut self, id: Id) -> bool {
        if self.busy() || self.find(id).is_none() { return false; }
        let left = self.find(id).unwrap().x > self.w / 2.0;
        self.shark = Some(Shark { id, x: if left { -24.0 } else { self.w + 24.0 }, y: (self.surface() + self.floor()) / 2.0, vx: if left { 40.0 } else { -40.0 }, vy: 0.0, face: if left { 1.0 } else { -1.0 }, t: 0.0, fed: false, mouth: 0.0 });
        true
    }
    /// The process refused to go: put everyone back.
    pub fn let_go(&mut self, id: Id) {
        for f in &mut self.fish { if f.p.id == id && matches!(f.state, State::Hooked | State::Doomed | State::Eaten) { f.state = State::Swim; f.vy = 20.0; } }
        if self.hook.as_ref().is_some_and(|h| h.id == id) { self.hook = None; }
        if let Some(s) = &mut self.shark { if s.id == id { s.fed = true; } }
    }

    pub fn step(&mut self, dt: f32) -> Vec<Event> {
        let mut out = vec![];
        self.time += dt;
        let v = &self.vitals;
        let want = if v.mem_total > 0 { v.mem_used as f32 / v.mem_total as f32 } else { 0.5 };
        self.level += (want - self.level) * (dt * 0.9).min(1.0);
        self.cpu += (v.cpu / 100.0 - self.cpu) * (dt * 1.5).min(1.0);
        let (top, floor, w) = (self.surface(), self.floor(), self.w);

        // schools: same program, same school
        let mut schools: HashMap<u32, (f32, f32, f32, f32, f32)> = HashMap::new();
        for f in &self.fish { if f.state == State::Swim { let e = schools.entry(f.school).or_default(); e.0 += f.x; e.1 += f.y; e.2 += f.vx; e.3 += f.vy; e.4 += 1.0; } }
        let spots: Vec<(f32, f32, f32)> = self.fish.iter().map(|f| (f.x, f.y, if matches!(f.state, State::Dead | State::Eaten) || f.kind == Kind::Krill { 0.0 } else { f.len })).collect();
        let shark = self.shark.as_ref().map(|s| (s.x, s.y));

        for (i, f) in self.fish.iter_mut().enumerate() {
            f.clock += dt;
            f.cpu += (f.p.cpu - f.cpu) * (dt * 2.0).min(1.0);
            f.len += (f.goal - f.len) * (dt * 1.6).min(1.0);
            f.wander += dt * 0.5;
            let effort = (f.cpu / 100.0).clamp(0.0, 1.6);
            let pace = match f.kind { Kind::Krill => 1.8, Kind::Shell => 0.25 + 3.0 * effort, Kind::Crab => 1.0 + 12.0 * effort, Kind::Turtle => 2.0, Kind::Whale => 3.2 + 10.0 * effort, Kind::Bones => 0.4, _ => 2.6 + 24.0 * effort.powf(0.6) };
            f.t += dt * (2.2 + pace * 0.55);
            match f.state {
                State::Swim | State::Doomed => {
                    let walk = fish::walks(f.kind);
                    let (mut ax, mut ay) = ((f.wander * 1.3 + i as f32).sin() * pace * 0.7, (f.wander + i as f32 * 2.4).sin() * pace * 0.35);
                    if f.x < f.len * 0.7 && f.vx < 0.0 || f.x > w - f.len * 0.7 && f.vx > 0.0 { f.vx *= 1.0 - (dt * 4.0).min(1.0); } else { ax += f.vx.signum() * (pace - f.vx.abs()) * 1.1; }
                    if let Some(s) = schools.get(&f.school) { if s.4 > 1.5 && f.kind != Kind::Krill {
                        let (cx, cy) = (s.0 / s.4, s.1 / s.4);
                        ax += (cx - f.x) * 0.05 + (s.2 / s.4 - f.vx) * 0.5; ay += (cy - f.y) * 0.09 + (s.3 / s.4 - f.vy) * 0.4;
                    } }
                    if f.kind != Kind::Krill { for (k, o) in spots.iter().enumerate() {
                        if k == i || o.2 == 0.0 { continue; }
                        let (dx, dy) = (f.x - o.0, (f.y - o.1) * 1.7);
                        let near = (f.len + o.2) * 0.58;
                        let d2 = dx * dx + dy * dy;
                        if d2 < near * near { let d = d2.sqrt().max(0.3); let push = (1.0 - d / near) * 24.0; ax += dx / d * push * 0.7; ay += dy / d * push; }
                    } }
                    // each school has somewhere to be, and keeps to its own depth
                    let h = f.school as f32 * 1e-7;
                    let goal = w * (0.5 + 0.44 * (self.time * 0.055 + h).sin() + 0.12 * (i as f32 * 2.4).sin());
                    ax += (goal - f.x).clamp(-40.0, 40.0) * if walk { 0.02 } else { 0.11 };
                    ay += (top + 3.0 + f.home * (floor - top - 6.0) - f.y) * 0.05;
                    for c in &self.crumbs { let (dx, dy) = (c.x - f.x, c.y - f.y); let d = dx.hypot(dy); if d < 34.0 && f.kind != Kind::Bones { ax += dx / d.max(1.0) * 26.0; ay += dy / d.max(1.0) * 22.0; } }
                    if let Some((sx, sy)) = shark { let (dx, dy) = (f.x - sx, f.y - sy); let d = dx.hypot(dy).max(1.0); if d < 46.0 { let k = if f.state == State::Doomed { 40.0 } else { 90.0 } * (1.0 - d / 46.0); ax += dx / d * k; ay += dy / d * k; } }
                    if f.y < top { ay += 130.0; }          // a leap ends in a splash
                    let m = f.len * 0.5 + 1.0;
                    if f.x < m { ax += (m - f.x) * 9.0; } if f.x > w - m { ax -= (f.x - w + m) * 9.0; }
                    let pad = (f.len * 0.28).max(1.5);
                    let up = if matches!(f.kind, Kind::Jelly | Kind::Octopus) { f.len * 0.5 } else { pad } + 1.5;
                    if f.y < top + up { ay += (top + up - f.y) * 9.0; } if f.y > floor - pad { ay -= (f.y - floor + pad) * 8.0; }
                    f.vx += ax * dt; f.vy += ay * dt; f.vy *= 1.0 - (1.6 * dt).min(0.9);
                    let cap = pace * 1.5 + if shark.is_some() { 32.0 } else if self.crumbs.is_empty() { 1.0 } else { 14.0 };
                    let sp = f.vx.hypot(f.vy); if sp > cap { let k = 1.0 - (1.0 - cap / sp) * (dt * 5.0).min(1.0); f.vx *= k; f.vy *= k; }
                    if walk { f.vy = 0.0; f.y += (floor - f.len * if f.kind == Kind::Shell { 0.17 } else { 0.2 } + 1.0 - f.y) * (dt * 3.0).min(1.0); }
                    f.x += f.vx * dt; f.y += f.vy * dt;
                    let dir = if f.vx.abs() > 0.35 { f.vx.signum() } else { f.face.signum() };
                    f.face += (dir - f.face) * (dt * 4.0).min(1.0);
                    let rate = effort * 0.9 + if f.kind == Kind::Whale { 0.12 } else { 0.0 };
                    if self.rng.f() < rate * dt && f.kind != Kind::Krill { let r = self.rng.range(0.2, 0.9); self.bubbles.push(Bubble { x: f.x + f.face * f.len * 0.42, y: f.y - 1.0, r, t: 0.0 }); }
                }
                State::Hooked => { if let Some(h) = &self.hook { f.x += (h.x - f.face * f.len * 0.34 - f.x) * (dt * 9.0).min(1.0); f.y += (h.y + 1.0 - f.y) * (dt * 9.0).min(1.0); f.t += dt * 16.0; } }
                State::Reeled => { f.y -= dt * 26.0; f.t += dt * 14.0; }
                State::Eaten => if f.clock > 5.0 { f.state = State::Swim; out.push(Event::Slipped(f.p.name.clone())); },
                State::Dead => { f.y += (top + 1.0 - f.y).clamp(-9.0, 9.0) * dt * 1.3; f.t += dt * 0.5; }
            }
        }
        self.fish.retain(|f| match f.state { State::Dead => f.clock < 7.0, State::Reeled => f.y > -f.len, _ => true });

        if let Some(h) = &mut self.hook {
            let mut done = false;
            match self.fish.iter_mut().find(|f| f.p.id == h.id && f.state != State::Dead) {
                Some(f) if !h.caught => {
                    h.x += (f.x + f.face * f.len * 0.36 - h.x) * (dt * 5.0).min(1.0);
                    h.y += (f.y - h.y).clamp(-34.0, 34.0) * (dt * 6.0).min(1.0) + 8.0 * dt * (h.y < f.y) as u8 as f32;
                    if (h.y - f.y).abs() < 2.0 && (h.x - f.x).abs() < f.len * 0.5 + 2.0 { h.caught = true; h.wait = 0.0; f.state = State::Hooked; out.push(Event::Terminate(h.id)); }
                }
                Some(f) if f.state == State::Reeled => { h.y = f.y - 1.0; h.x = f.x + f.face * f.len * 0.34; }
                Some(f) => {
                    h.wait += dt; h.y += ((top + 5.0 - h.y) * 0.5 + (self.time * 9.0).sin() * 9.0) * dt;
                    if h.wait > 6.0 { f.state = State::Swim; f.vy = 22.0; out.push(Event::Slipped(f.p.name.clone())); done = true; }
                }
                None => { h.y -= 40.0 * dt; if h.y < -4.0 { done = true; } }
            }
            if done { self.hook = None; }
        }
        if let Some(s) = &mut self.shark {
            s.t += dt;
            let prey = self.fish.iter_mut().find(|f| f.p.id == s.id && matches!(f.state, State::Swim | State::Doomed));
            let (tx, ty) = match &prey { Some(f) if !s.fed => (f.x, f.y), _ => (if s.face > 0.0 { w + 90.0 } else { -90.0 }, s.y - 2.0) };
            let (dx, dy) = (tx - s.x, ty - s.y); let d = dx.hypot(dy).max(0.1);
            let speed = if s.fed { 30.0 } else { 34.0 + s.t * 11.0 };
            s.vx += (dx / d * speed - s.vx) * (dt * 2.6).min(1.0); s.vy += (dy / d * speed - s.vy) * (dt * 2.6).min(1.0);
            s.x += s.vx * dt; s.y += s.vy * dt;
            s.face += (s.vx.signum() - s.face) * (dt * 5.0).min(1.0);
            let near = !s.fed && d < 26.0;
            s.mouth += (near as u8 as f32 - s.mouth) * (dt * 7.0).min(1.0);
            if let Some(f) = prey { if !s.fed {
                f.state = State::Doomed;
                let nose = s.x + s.face * 15.0;
                if (f.x - nose).hypot(f.y - s.y) < 6.0 + f.len * 0.25 {
                    s.fed = true; f.state = State::Eaten; f.clock = 0.0; out.push(Event::Destroy(s.id));
                    for _ in 0..14 { let (bx, by, r) = (f.x + self.rng.range(-4.0, 4.0), f.y + self.rng.range(-3.0, 3.0), self.rng.range(0.3, 1.3)); self.bubbles.push(Bubble { x: bx, y: by, r, t: 0.0 }); }
                }
            } }
            if s.fed && (s.x < -60.0 || s.x > w + 60.0) || s.t > 14.0 { self.shark = None; }
        }
        for b in &mut self.bubbles { b.t += dt; b.y -= (6.0 + b.r * 7.0) * dt; b.x += (b.t * 5.0 + b.r * 9.0).sin() * 2.4 * dt; }
        self.bubbles.retain(|b| b.y > top + 0.5);
        if self.rng.f() < dt * 0.7 { let x = w * 0.82 + self.rng.range(-0.6, 0.6); let r = self.rng.range(0.2, 0.8); self.bubbles.push(Bubble { x, y: floor - 2.0, r, t: 0.0 }); }
        let mouths: Vec<(f32, f32, f32)> = self.fish.iter().filter(|f| f.state == State::Swim && f.kind != Kind::Krill).map(|f| (f.x + f.face * f.len * 0.4, f.y, f.len * 0.12 + 1.2)).collect();
        for c in &mut self.crumbs { c.t += dt; c.y += 3.2 * dt; c.x += (c.t * 2.0 + c.x).sin() * dt; }
        self.crumbs.retain(|c| c.y < floor && !mouths.iter().any(|m| (m.0 - c.x).hypot(m.1 - c.y) < m.2));
        out
    }

    // -------------------------------------------------------------- painting

    pub fn water(&self, y: f32) -> Rgb {
        let d = ((y - self.surface()) / (self.floor() - self.surface())).clamp(0.0, 1.0);
        // a hard-working machine has warmer, greener water
        let (a, b, c) = (Rgb::hex(0x3fc1d0), Rgb::hex(0x1c7fb0), Rgb::hex(0x123f7c));
        let k = if d < 0.45 { a.mix(b, d / 0.45) } else { b.mix(c, (d - 0.45) / 0.55) };
        k.mix(Rgb::hex(0x4f9e6a), self.cpu * 0.5)
    }

    pub fn paint(&self, c: &mut Canvas, shown: &dyn Fn(&Proc) -> bool, selected: Option<Id>) {
        let (top, floor, t) = (self.surface(), self.floor(), self.time);
        let air = Rgb::hex(0x17202e);
        for x in 0..c.w {
            let fx = x as f32;
            let wave = top + (fx * 0.13 + t * 1.3).sin() * 0.55 + (fx * 0.31 - t * 1.9).sin() * 0.35;
            let dune = floor + (fx * 0.07).sin() * 1.1 + (fx * 0.19 + 2.0).sin() * 0.5;
            for y in 0..c.h {
                let fy = y as f32 + 0.5;
                let col = if fy < wave { air.mix(Rgb::hex(0x24344a), fy / top.max(1.0)) }
                else if fy < dune {
                    let mut k = self.water(fy);
                    if fy < wave + 1.0 { k = Rgb::hex(0xd8fbff).mix(k, 0.25); }
                    let slant = fx + (fy - top) * 0.55;
                    let ray = ((slant * 0.055 + t * 0.05).sin() + (slant * 0.021 - t * 0.035).sin() * 0.8 - 0.55).max(0.0);
                    k.add(ray * 0.085 * (1.0 - (fy - top) / (floor - top)).max(0.0))
                } else {
                    let grain = ((x * 73 + y * 151) % 17) as f32 / 17.0;
                    let light = ((fx * 0.35 + t * 0.7).sin() * (fx * 0.12 - t * 0.4).sin()).max(0.0) * 0.12;
                    Rgb::hex(0xe3c98f).scale(0.86 + grain * 0.1 + light - (fy - dune) * 0.035).mix(self.water(floor), 0.1)
                };
                c.set(x, y, col);
            }
        }
        self.plants(c);
        let mut order: Vec<&Fish> = self.fish.iter().collect();
        order.sort_by(|a, b| (a.kind != Kind::Krill).cmp(&(b.kind != Kind::Krill)).then(b.depth.total_cmp(&a.depth)));
        for f in order {
            if f.state == State::Eaten { continue; }
            let lit = selected == Some(f.p.id);
            let dim = !shown(&f.p) && !lit;
            let w = self.water(f.y);
            let fade = match f.state { State::Dead => (1.0 - (f.clock - 4.5).max(0.0) / 2.5).clamp(0.0, 1.0), _ => 1.0 };
            let roll = match f.state { State::Dead => (f.clock * 2.4).min(std::f32::consts::PI), State::Hooked | State::Reeled => -1.1 * f.face.signum() + (f.t * 1.4).sin() * 0.25, _ if fish::walks(f.kind) => 0.0, _ => (f.vy / (f.vx.abs() + 7.0) * 0.6 * f.face.signum()).clamp(-0.5, 0.5) };
            fish::draw(c, f.kind, Pose { x: f.x, y: f.y, len: f.len, face: f.face, t: f.t, seed: f.seed, heat: ((f.cpu - 85.0) / 120.0).clamp(0.0, 0.8), roll, alpha: fade * if dim { 0.16 } else { 1.0 }, depth: if lit { 0.0 } else { f.depth * 0.75 }, mouth: 0.0 }, w);
        }
        for k in &self.crumbs { c.blend(k.x as i32, k.y as i32, Rgb::hex(0xffc861), 1.0); }
        for b in &self.bubbles { let (x, y) = (b.x as i32, b.y as i32); c.blend(x, y, Rgb::hex(0xdffaff), 0.45 + 0.3 * b.r.min(1.0)); if b.r > 0.75 { c.blend(x + 1, y, Rgb::hex(0xdffaff), 0.3); c.blend(x, y + 1, Rgb::hex(0xdffaff), 0.25); } }
        if let Some(h) = &self.hook {
            let line = Rgb::hex(0xf4f7fa);
            for y in 0..h.y.max(0.0) as i32 { c.blend(h.x as i32, y, line, 0.75); }
            for (dx, dy) in [(0, 0), (0, 1), (0, 2), (-1, 3), (-2, 2)] { c.blend(h.x as i32 + dx, h.y as i32 + dy, line, 1.0); }
        }
        if let Some(s) = &self.shark { fish::draw(c, Kind::Shark, Pose { x: s.x, y: s.y, len: (self.w * 0.34).clamp(26.0, 48.0), face: s.face, t: s.t * 9.0, seed: 1, heat: 0.0, roll: (s.vy / (s.vx.abs() + 14.0) * 0.5 * s.face.signum()).clamp(-0.4, 0.4), alpha: 1.0, depth: 0.0, mouth: s.mouth }, self.water(s.y)); }
    }

    fn plants(&self, c: &mut Canvas) {
        let (floor, top, t) = (self.floor(), self.surface(), self.time);
        let n = (self.w / 11.0) as i32;
        for i in 0..n {
            let r = |k: i32| (((i * 7919 + k * 104_729) as u32).wrapping_mul(2_654_435_761) >> 12 & 1023) as f32 / 1023.0;
            let x = (i as f32 + 0.15 + 0.7 * r(1)) * 11.0;
            if r(2) < 0.62 {
                let tall = ((0.18 + 0.42 * r(3) * r(3)) * (floor - top)).max(5.0);
                let c1 = [Rgb::hex(0x2f9e63), Rgb::hex(0x3c8a4e), Rgb::hex(0x7da83c)][(r(4) * 2.99) as usize];
                for k in 0..tall as i32 {
                    let f = k as f32 / tall;
                    let sway = (t * 0.9 + k as f32 * 0.16 + i as f32).sin() * 2.6 * f;
                    let (px, py) = ((x + sway) as i32, floor as i32 + 1 - k);
                    let col = c1.mix(self.water(py as f32), 0.32 - 0.2 * f);
                    c.blend(px, py, col, 1.0);
                    if k % 3 == 0 && k > 1 { let s = if k % 2 == 0 { 1 } else { -1 }; c.blend(px + s, py, col, 0.95); if tall > 9.0 { c.blend(px + 2 * s, py - 1, col, 0.7); } }
                }
            } else if r(2) < 0.85 {
                // coral
                let col = [Rgb::hex(0xf0708c), Rgb::hex(0xf29c50), Rgb::hex(0xb77ae0)][(r(5) * 2.99) as usize].mix(self.water(floor), 0.2);
                let s = 2.5 + 3.0 * r(6);
                for (a, l) in [(-0.9f32, 0.75f32), (-0.35, 1.0), (0.2, 0.85), (0.75, 1.0)] { for k in 0..(s * l * 1.5) as i32 { let q = k as f32; c.blend((x + a.sin() * q) as i32, (floor + 1.0 - a.cos() * q) as i32, col.scale(0.85 + 0.03 * q), 1.0); } }
            } else {
                // stone
                let s = 2.0 + 3.0 * r(6);
                for dy in 0..=s as i32 { for dx in -(s * 1.7) as i32..=(s * 1.7) as i32 { let q = (dx as f32 / (s * 1.7)).powi(2) + (dy as f32 / s).powi(2); if q <= 1.0 { c.blend(x as i32 + dx, floor as i32 + 1 - dy, Rgb::hex(0x7f8ea0).scale(0.62 + 0.4 * dy as f32 / s).mix(self.water(floor), 0.2), 1.0); } } }
            }
        }
        // a treasure chest with a leaky lid
        let (x, y) = ((self.w * 0.82) as i32, floor as i32);
        for dx in -4..=4i32 { for dy in 0..5 { let edge = dx.abs() == 4 || dy == 0 || dy == 3; if dy == 4 && dx.abs() == 4 { continue; } c.blend(x + dx, y - dy + 1, if dx == 0 && (2..=3).contains(&dy) { Rgb::hex(0xffd75e) } else if edge { Rgb::hex(0x5d3a1f) } else { Rgb::hex(0x9a6433) }, 1.0); } }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::procs::{Demo, Source};

    fn run(t: &mut Tank, secs: f32) -> Vec<Event> { let mut e = vec![]; for _ in 0..(secs * 30.0) as i32 { e.extend(t.step(1.0 / 30.0)); } e }
    fn filled() -> (Tank, Demo) { let mut t = Tank::new(120, 70); let mut d = Demo::new(); let (p, v) = d.poll(); t.update(p, v); (t, d) }

    #[test]
    fn one_fish_per_process_and_they_stay_in_the_tank() {
        let (mut t, mut d) = filled();
        assert_eq!(t.fish.len(), d.poll().0.iter().filter(|p| p.age != 1 || p.name != "x").count().min(t.fish.len()));
        run(&mut t, 40.0);
        for f in &t.fish {
            assert!(f.x > -6.0 && f.x < 126.0, "{} swam to x={}", f.p.name, f.x);
            assert!(f.y > t.surface() - 6.0 && f.y < 70.0, "{} at y={}", f.p.name, f.y);
        }
    }
    #[test]
    fn the_hook_reaches_its_fish_then_asks_the_process_to_quit() {
        let (mut t, mut d) = filled();
        let id = t.fish.iter().find(|f| f.p.name == "spotify").unwrap().p.id;
        assert!(t.cast(id));
        assert!(!t.cast(id), "one line at a time");
        let e = run(&mut t, 8.0);
        assert!(e.contains(&Event::Terminate(id)));
        d.kill(id, false).unwrap();
        let (p, v) = d.poll();
        assert!(t.update(p, v).contains(&Event::Left("spotify".into())));
        run(&mut t, 10.0);
        assert!(t.find(id).is_none() && !t.busy());
    }
    #[test]
    fn a_stubborn_process_slips_the_hook() {
        let (mut t, _) = filled();
        let id = t.fish.iter().find(|f| f.p.name == "vim").unwrap().p.id;
        t.cast(id);
        let e = run(&mut t, 20.0);
        assert!(e.contains(&Event::Slipped("vim".into())));
        assert!(t.find(id).is_some() && !t.busy());
    }
    #[test]
    fn a_process_nobody_collects_leaves_a_skeleton() {
        let (mut t, mut d) = filled();
        let id = t.fish.iter().find(|f| f.p.name == "slack").unwrap().p.id;
        t.release_shark(id);
        while !t.step(1.0 / 30.0).contains(&Event::Destroy(id)) {}
        let (mut p, v) = d.poll();
        p.iter_mut().find(|p| p.id == id).unwrap().zombie = true;
        assert!(t.update(p, v).contains(&Event::Skeleton("slack".into())));
        assert_eq!(t.find(id).unwrap().kind, Kind::Bones);
    }
    #[test]
    fn a_reused_number_is_a_stranger() {
        let (mut t, mut d) = filled();
        let old = t.fish.iter().find(|f| f.p.name == "spotify").unwrap().p.clone();
        for shark in [true, false] {
            if shark { t.release_shark(old.id); } else { t.cast(old.id); }
            t.step(1.0 / 30.0);
            // it leaves by itself, and an innocent program is given its number
            let (mut p, v) = d.poll();
            let q = p.iter_mut().find(|p| p.id == old.id).unwrap();
            q.id.born += 1000; q.name = "innocent".into();
            let new = q.id;
            t.update(p, v);
            assert!(t.find(old.id).is_none() && t.find(new).is_some());
            for e in run(&mut t, 16.0) { assert!(!matches!(e, Event::Destroy(_) | Event::Terminate(_)), "went after {e:?}"); }
            let (p, v) = Demo::new().poll(); t = Tank::new(120, 70); t.update(p, v);
        }
    }
    #[test]
    fn a_leak_shows() {
        let (mut t, mut d) = filled();
        let (mut p, v) = d.poll();
        let mut small = p[0].clone(); small.id.pid = 9; small.name = "leaky".into(); small.mem = 2 << 20;
        p.push(small.clone()); t.update(p.clone(), v.clone()); run(&mut t, 3.0);
        assert_eq!(t.find(small.id).unwrap().kind, Kind::Krill);
        let was = t.find(small.id).unwrap().len;
        p.last_mut().unwrap().mem = 4 << 30; t.update(p.clone(), v.clone()); run(&mut t, 6.0);
        let f = t.find(small.id).unwrap();
        assert!(f.kind != Kind::Krill && f.len > was * 4.0, "still {:?}, {} long", f.kind, f.len);
        // and no flickering for something that hovers around the line
        let mut seen = vec![];
        for mb10 in [48u64, 52, 48, 52, 49, 51] { p.last_mut().unwrap().mem = (mb10 << 20) / 10; t.update(p.clone(), v.clone()); seen.push(t.find(small.id).unwrap().kind); }
        assert!(seen.windows(2).all(|w| w[0] == w[1]), "{seen:?}");
    }
    #[test]
    fn the_shark_always_catches_up() {
        for name in ["ffmpeg", "bash", "chrome", "cron", "dockerd"] {
            let (mut t, _) = filled();
            run(&mut t, 3.0);
            let id = t.fish.iter().find(|f| f.p.name == name).unwrap().p.id;
            assert!(t.release_shark(id));
            assert!(run(&mut t, 13.0).contains(&Event::Destroy(id)), "{name} got away");
        }
    }
    #[test]
    fn more_memory_in_use_raises_the_water() {
        let (mut t, _) = filled();
        t.vitals.mem_used = t.vitals.mem_total / 10; run(&mut t, 12.0); let low = t.surface();
        t.vitals.mem_used = t.vitals.mem_total; run(&mut t, 12.0);
        assert!(t.surface() < low - 10.0);
    }
    #[test]
    fn tiny_and_huge_terminals_work() {
        for (w, h) in [(8, 4), (30, 10), (400, 200)] {
            let mut t = Tank::new(w, h * 2); let (p, v) = Demo::new().poll(); t.update(p, v); run(&mut t, 2.0);
            let mut c = Canvas::new(w, h, true); t.paint(&mut c, &|_| true, None);
        }
    }
}
