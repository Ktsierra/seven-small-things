//! The creatures. Each species is a function from a point on its body to a colour,
//! so any animal can be drawn at any size. `u` runs along the body (1 = nose),
//! `v` runs down it, both in half-lengths.
use crate::canvas::{Canvas, Rgb};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind { Fish, Eel, Crab, Shell, Whale, Jelly, Octopus, Turtle, Krill, Bones, Shark }

/// What swims for a given program. Shells are shells. Rust is crabs. You get the idea.
pub fn species(name: &str, mem: u64, zombie: bool) -> Kind {
    let n = name.to_lowercase();
    let is = |l: &[&str]| l.iter().any(|x| n == *x);
    let has = |l: &[&str]| l.iter().any(|x| n.starts_with(x));
    if zombie { Kind::Bones }
    else if is(&["bash", "zsh", "sh", "dash", "ksh", "tcsh", "csh", "nu", "pwsh", "powershell", "cmd", "elvish", "xonsh", "-bash", "-zsh"]) { Kind::Shell }
    else if is(&["rustc", "cargo", "rust-analyzer", "rustup", "clippy-driver"]) { Kind::Crab }
    else if has(&["docker", "containerd", "com.docker", "podman", "vmmem", "colima"]) { Kind::Whale }
    else if has(&["python", "ipython", "jupyter", "conda", "uvicorn"]) { Kind::Eel }
    else if has(&["node", "npm", "deno", "bun", "electron"]) { Kind::Jelly }
    else if has(&["kube", "k3s", "minikube", "k9s"]) { Kind::Octopus }
    else if is(&["systemd", "launchd", "init", "services", "wininit", "smss"]) { Kind::Turtle }
    else if mem < 5 << 20 { Kind::Krill }
    else { Kind::Fish }
}

pub fn walks(k: Kind) -> bool { matches!(k, Kind::Crab | Kind::Shell) }

/// Body length in pixels for a resident set size: every doubling adds the same amount.
pub fn length(mem: u64, kind: Kind) -> f32 {
    let mb = mem as f32 / 1_048_576.0;
    let l = 4.6 + 3.9 * (1.0 + mb / 9.0).log2();
    match kind {
        Kind::Krill => 3.0,
        Kind::Whale => l.max(22.0) * 1.15,
        Kind::Eel => l.max(12.0) * 1.35,
        Kind::Shell => l.clamp(6.0, 11.0),
        Kind::Crab => l.clamp(9.0, 26.0) * 0.8,
        Kind::Jelly | Kind::Octopus => l.max(9.0) * 0.8,
        Kind::Turtle => 17.0,
        Kind::Bones => l.max(10.0),
        Kind::Shark => 40.0,
        Kind::Fish => l,
    }
}

pub fn hash(s: &str) -> u32 { s.bytes().fold(2_166_136_261u32, |h, b| (h ^ b as u32).wrapping_mul(16_777_619)) }

#[derive(Clone, Copy)]
pub struct Pose {
    pub x: f32, pub y: f32, pub len: f32,
    /// -1 facing left, 1 facing right, in between while turning.
    pub face: f32,
    /// Swimming phase.
    pub t: f32,
    pub seed: u32,
    /// 0 fine, 1 working flat out.
    pub heat: f32,
    /// Radians. Upside down when dead.
    pub roll: f32,
    pub alpha: f32,
    /// 0 near the glass, 1 far away and tinted by the water.
    pub depth: f32,
    pub mouth: f32,
}

const INK: Rgb = Rgb::hex(0x10202c);
const WHITE: Rgb = Rgb::hex(0xfdfaf0);

pub fn draw(c: &mut Canvas, kind: Kind, p: Pose, water: Rgb) {
    if kind == Kind::Krill { return krill(c, p, water); }
    let half = p.len / 2.5;
    let (reach_u, reach_v) = match kind { Kind::Jelly | Kind::Octopus => (1.1, 2.3), Kind::Shark => (1.7, 0.95), _ => (1.7, 1.1) };
    let r = half * f32::max(reach_u, reach_v) + 1.0;
    let (rx, ry) = if p.roll.abs() < 0.05 { (half * reach_u + 1.0, half * reach_v + 1.0) } else { (r, r) };
    let squash = p.face.abs().max(0.3) * if p.face < 0.0 { -1.0 } else { 1.0 };
    let (sin, cos) = p.roll.sin_cos();
    let look = Look::new(p.seed);
    for py in (p.y - ry).floor() as i32..=(p.y + ry).ceil() as i32 {
        if py < 0 || py >= c.h as i32 { continue; }
        for hx in ((p.x - rx) * 2.0).floor() as i32..=((p.x + rx) * 2.0).ceil() as i32 {
            if hx < 0 || hx >= c.w as i32 * 2 { continue; }
            // several samples per half-pixel keep small fish from looking like crumbs
            let (mut sum, mut hit) = (Rgb(0.0, 0.0, 0.0), 0.0);
            for (ox, oy) in [(0.125, 0.17), (0.375, 0.5), (0.125, 0.83)] {
                let (dx, dy) = ((hx as f32 * 0.5 + ox - p.x) / half, (py as f32 + oy - p.y) / half);
                let (dx, dy) = (dx * cos + dy * sin, -dx * sin + dy * cos);
                let (u, v) = (dx / squash, dy);
                let s = match kind {
                    Kind::Fish => fish(u, v, &p, &look), Kind::Eel => eel(u, v, &p), Kind::Crab => crab(u, v, &p), Kind::Shell => shell(u, v, &p, &look),
                    Kind::Whale => whale(u, v, &p), Kind::Jelly => jelly(u, v, &p, &look), Kind::Octopus => octopus(u, v, &p), Kind::Turtle => turtle(u, v, &p),
                    Kind::Bones => bones(u, v, &p), Kind::Shark => shark(u, v, &p), Kind::Krill => None,
                };
                if let Some((col, a)) = s { sum = Rgb(sum.0 + col.0 * a, sum.1 + col.1 * a, sum.2 + col.2 * a); hit += a; }
            }
            if hit > 0.0 {
                let mut col = sum.scale(1.0 / hit);
                if p.heat > 0.0 { col = col.mix(Rgb::hex(0xff5a36), p.heat * (0.35 + 0.2 * (p.t * 1.7).sin())); }
                c.blend_half(hx as usize, py as usize, col.mix(water, p.depth * 0.5), hit / 3.0 * p.alpha);
            }
        }
    }
}

type Paint = Option<(Rgb, f32)>;

struct Look { a: Rgb, b: Rgb, height: f32, pattern: u32, fork: f32, fin: f32 }
impl Look {
    fn new(seed: u32) -> Look {
        // reef colours: skip the greens and blues that vanish into the water
        const HUES: [f32; 10] = [0.02, 0.06, 0.10, 0.135, 0.93, 0.87, 0.80, 0.99, 0.47, 0.60];
        let f = |k: u32| ((seed.wrapping_mul(2_654_435_761).rotate_left(k * 5 + 3) >> 7) & 1023) as f32 / 1023.0;
        let hue = HUES[(f(1) * 9.99) as usize] + (f(2) - 0.5) * 0.03;
        let l = 0.5 + 0.14 * f(3);
        let b = match (f(4) * 4.0) as u32 { 0 => WHITE, 1 => Rgb::hsl(hue + 0.09, 0.9, 0.72), 2 => Rgb::hsl(hue + 0.5, 0.55, 0.34), _ => Rgb::hex(0xffe26a) };
        Look { a: Rgb::hsl(hue, 0.86, l), b, height: 0.34 + 0.26 * f(5) * f(5) + 0.06 * f(6), pattern: (f(7) * 5.99) as u32, fork: 0.35 + 0.7 * f(8), fin: 0.14 + 0.2 * f(9) }
    }
}

fn wag(u: f32, t: f32, amp: f32) -> f32 { amp * (t + u * 2.1).sin() * ((1.0 - u) * 0.5).powi(2) }

fn eye(u: f32, v: f32, at: (f32, f32), r: f32, len: f32) -> Paint {
    let d = ((u - at.0).powi(2) + (v - at.1).powi(2)).sqrt();
    if len < 9.0 { return (d < 1.35 / len).then_some((INK, 1.0)); }
    if d < r * 0.55 { Some((INK, 1.0)) } else if d < r { Some((WHITE, 1.0)) } else { None }
}

fn fish(u: f32, v: f32, p: &Pose, k: &Look) -> Paint {
    let v = v - wag(u, p.t, 0.3);
    let h = k.height * (1.0 - u * u).max(0.0).powf(0.58) * (1.0 - 0.22 * (-u).max(0.0));
    if u.abs() < 1.0 && v.abs() < h {
        if let Some(e) = eye(u, v, (0.6, -h * 0.22), 0.17, p.len) { return Some(e); }
        if p.len > 14.0 && u > 0.82 && (v - 0.05).abs() < 0.03 { return Some((k.a.scale(0.45), 1.0)); }
        // side fin
        if p.len > 11.0 { let (fu, fv) = (u - 0.08, v - h * 0.25 - 0.04 * p.t.sin()); if fu < 0.0 && fu > -0.32 && fv.abs() < -fu * 0.42 { return Some((k.a.mix(k.b, 0.5).scale(0.8), 1.0)); } }
        let y = v / h;
        let band = match k.pattern {
            0 => ((u - 0.28).abs() < 0.1 || (u + 0.3).abs() < 0.1) as u8 as f32,
            1 => ((u * 9.0).sin() > 0.35) as u8 as f32,
            2 => (u < -0.15 + y * 0.25) as u8 as f32,
            3 => (y.abs() < 0.24) as u8 as f32,
            4 => ((u * 11.0).sin() * (v * 16.0).sin() > 0.42) as u8 as f32,
            _ => 0.0,
        };
        let base = k.a.mix(k.b, band * 0.92);
        // dark back, pale belly: the shading real fish use to hide
        return Some((if y < 0.0 { base.scale(1.0 + y * 0.32) } else { base.mix(WHITE, y * 0.42) }, 1.0));
    }
    if (-1.55..-0.82).contains(&u) { let s = -u - 0.76; if v.abs() < s * 0.62 && v.abs() > (s - 0.42) * k.fork { return Some((k.a.mix(k.b, 0.35).scale(0.9), 0.95)); } }
    if (-0.55..0.4).contains(&u) && v < 0.0 { let top = h + k.fin * (1.0 - ((u + 0.2) / 0.62).powi(2)).max(0.0); if v > -top { return Some((k.a.scale(0.74), 0.92)); } }
    if (-0.4..0.05).contains(&u) && v > 0.0 && v < h + k.fin * 0.6 * (0.05 - u) / 0.45 { return Some((k.a.scale(0.8), 0.9)); }
    None
}

fn eel(u: f32, v: f32, p: &Pose) -> Paint {
    if !(-1.6..1.0).contains(&u) { return None; }
    let mid = 0.2 * (u * 3.6 + p.t).sin() * (1.25 - u) * 0.6;
    let thick = 0.105 * ((1.0 - u) * 7.0).min(1.0).max(0.0).sqrt() * ((u + 1.65) * 1.4).min(1.0);
    let d = v - mid;
    if d.abs() > thick.max(0.6 / p.len) { return None; }
    if let Some(e) = eye(u, d, (0.84, -0.02), 0.055, p.len.max(9.0)) { if e.0 == INK || p.len > 26.0 { return Some(e); } }
    let (blue, gold) = (Rgb::hex(0x3f7fc0), Rgb::hex(0xffd548));
    let c = if u > -0.3 + (d / thick) * 0.12 { blue } else { gold };
    Some((if d < 0.0 { c.scale(0.9) } else { c.mix(WHITE, 0.25) }, 1.0))
}

fn crab(u: f32, v: f32, p: &Pose) -> Paint {
    let (red, dark) = (Rgb::hex(0xf0592a), Rgb::hex(0xb93a16));
    let step = p.t.sin() * 0.08;
    for s in [-1.0f32, 1.0] {
        let e = ((u - s * 0.22).powi(2) + (v + 0.52).powi(2)).sqrt();
        if e < 0.06 { return Some((INK, 1.0)); } if e < 0.13 { return Some((WHITE, 1.0)); }
        if (u - s * 0.22).abs() < 0.05 && (-0.45..-0.2).contains(&v) { return Some((dark, 1.0)); }
        let (cu, cv) = (u * s - 0.98, v + 0.42 + step * s);
        let d = (cu * cu + cv * cv * 1.2).sqrt();
        if d < 0.27 && !(cv < -0.02 && cu.abs() < -cv * 0.55) { return Some((red, 1.0)); }
        if (0.6..0.95).contains(&(u * s)) && (v + 0.05 + (u * s - 0.6) * 0.7).abs() < 0.08 { return Some((dark, 1.0)); }
        for k in 0..3 { let x = u * s - 0.42 - k as f32 * 0.2; if (0.18..0.55).contains(&v) && (x - (v - 0.18) * 0.5 - step * if k == 1 { -1.0 } else { 1.0 }).abs() < 0.055 { return Some((dark, 1.0)); } }
    }
    let b = (u / 0.72).powi(2) + ((v - 0.02) / 0.34).powi(2);
    if b < 1.0 { return Some((if v < 0.0 { red.mix(WHITE, 0.12 - v * 0.3) } else { dark.mix(red, 0.5) }, 1.0)); }
    None
}

fn shell(u: f32, v: f32, p: &Pose, k: &Look) -> Paint {
    // a hermit crab's borrowed home, peeking out when its owner is busy
    let (x, y) = (u + 0.1, v - 0.5);
    let a = y.atan2(x);
    let r = (x * x + y * y * 1.15).sqrt();
    if y <= 0.02 && r < 1.0 {
        let swirl = (r * 9.0 + a * 1.6).sin();
        let c = Rgb::hsl(0.07 + 0.05 * k.fin, 0.55, 0.78).mix(Rgb::hsl(0.98, 0.5, 0.6), (swirl * 0.5 + 0.5) * 0.85);
        return Some((if r > 0.88 { c.scale(0.72) } else { c }, 1.0));
    }
    let out = 0.35 + 0.65 * p.heat.max(0.25 * (p.t * 0.3).sin().max(0.0));
    if (0.75..0.8 + out * 0.6).contains(&u) && (0.28..0.55).contains(&v) { return Some((if u > 0.7 + out * 0.5 && v < 0.38 { INK } else { Rgb::hex(0xe8774a) }, 1.0)); }
    None
}

fn whale(u: f32, v: f32, p: &Pose) -> Paint {
    let (blue, deep) = (Rgb::hex(0x4f9fd8), Rgb::hex(0x2b6ba3));
    let v = v - wag(u, p.t * 0.6, 0.16);
    let h = 0.46 * (1.0 - ((u - 0.18) / 0.84).abs().powf(2.6)).max(0.0).powf(0.6) * (1.0 - 0.35 * (0.2 - u).max(0.0));
    if (-0.66..1.02).contains(&u) && v.abs() < h {
        if let Some(e) = eye(u, v, (0.66, 0.02), 0.06, p.len.max(9.0)) { return Some(e); }
        if u > 0.62 && (v - 0.14).abs() < 0.022 { return Some((deep, 1.0)); }
        if v > h * 0.42 { return Some((if ((u * 26.0).sin() > 0.55) && u > -0.1 { Rgb::hex(0xb9d8ea) } else { Rgb::hex(0xe4f1f7) }, 1.0)); }
        return Some((blue.scale(1.0 + v * 0.35), 1.0));
    }
    if (-1.25..-0.5).contains(&u) { let s = (-u - 0.5) / 0.75; let w = 0.17 * (1.0 - s) + 0.05; if (v + s * 0.2).abs() < w { return Some((blue.scale(0.92), 1.0)); } }
    let (fu, fv) = (u + 1.32, v + 0.3);
    if fu.abs() < 0.3 && fv.abs() < 0.3 && (fv + 0.08 - fu.abs() * -0.55).abs() < 0.1 { return Some((deep, 1.0)); }
    if (-0.05..0.3).contains(&u) && (h * 0.8..h + 0.24).contains(&v) && (v - h * 0.8) < (0.3 - u) { return Some((deep, 1.0)); }
    None
}

fn jelly(u: f32, v: f32, p: &Pose, _: &Look) -> Paint {
    let (c, light) = (Rgb::hex(0x7ee08a), Rgb::hex(0xd9ffd0));
    let pulse = 1.0 + 0.1 * p.t.sin();
    let (x, y) = (u / (0.82 * pulse), (v + 0.45) / (0.72 / pulse));
    let r = x * x + y * y;
    if y < 0.12 && r < 1.0 { let rim = (r > 0.74) as u8 as f32; return Some((c.mix(light, 0.25 + 0.5 * rim + (-y) * 0.2), 0.62 + 0.3 * rim)); }
    if y >= 0.1 && v < 2.0 {
        for k in 0..5 { let bx = -0.56 + k as f32 * 0.28; let s = v + 0.4; if (u - bx - 0.12 * (s * 3.4 - p.t * 1.1 + k as f32).sin() * s).abs() < (0.075 - s * 0.018).max(0.5 / p.len) && s < 1.5 + 0.5 * ((k * 7 % 3) as f32) { return Some((light, 0.55 - s * 0.14)); } }
    }
    None
}

fn octopus(u: f32, v: f32, p: &Pose) -> Paint {
    let (c, d) = (Rgb::hex(0xb46be0), Rgb::hex(0x7a3fb0));
    for s in [-0.24f32, 0.24] { let e = ((u - s).powi(2) + (v + 0.22).powi(2)).sqrt(); if e < 0.07 { return Some((INK, 1.0)); } if e < 0.16 { return Some((WHITE, 1.0)); } }
    if (u / 0.62).powi(2) + ((v + 0.5) / 0.66).powi(2) < 1.0 { return Some((c.mix(WHITE, (-v * 0.2).max(0.0)), 1.0)); }
    for k in 0..6 { let bx = -0.6 + k as f32 * 0.24; let s = v + 0.1; if s > 0.0 && s < 1.5 && (u - bx * (1.0 + s * 0.5) - 0.17 * (s * 3.2 - p.t * 0.9 + k as f32 * 1.3).sin() * s).abs() < 0.12 - s * 0.055 { return Some((if k % 2 == 0 { c } else { d }, 1.0)); } }
    None
}

fn turtle(u: f32, v: f32, p: &Pose) -> Paint {
    let (skin, shell) = (Rgb::hex(0x9ccb6a), Rgb::hex(0x7a6234));
    let f = p.t.sin() * 0.2;
    if let Some(e) = eye(u, v, (1.02, -0.12), 0.07, 9.0f32.max(p.len)) { if ((u - 1.02).powi(2) + (v + 0.12).powi(2)).sqrt() < 0.06 { return Some(e); } }
    let y = (v - 0.05) / 0.5;
    if v < 0.1 && (u / 0.78).powi(2) + y * y < 1.0 { return Some((if (u * 8.0).sin() * ((v + 0.2) * 11.0).sin() > 0.1 { shell.mix(Rgb::hex(0xc9a65a), 0.55) } else { shell }, 1.0)); }
    if u.abs() < 0.8 && (0.08..0.2).contains(&v) { return Some((Rgb::hex(0xe8d9a0), 1.0)); }
    if ((u - 0.98) / 0.24).powi(2) + ((v + 0.06) / 0.18).powi(2) < 1.0 { return Some((skin, 1.0)); }
    for (bx, s) in [(0.45f32, 1.0f32), (-0.5, -1.0)] { let (x, yy) = (u - bx + 0.35 * (v - 0.15), v - 0.15); if (0.0..0.5 + f * s).contains(&yy) && x.abs() < 0.17 - yy * 0.12 { return Some((skin.scale(0.88), 1.0)); } }
    None
}

fn bones(u: f32, v: f32, p: &Pose) -> Paint {
    let c = Rgb::hex(0xe6e4d8);
    let v = v - wag(u, p.t * 0.4, 0.12);
    let head = ((u - 0.66) / 0.34).powi(2) + (v / 0.3).powi(2);
    if head < 1.0 { return if (u - 0.7).powi(2) + (v + 0.05).powi(2) < 0.012 { Some((INK, 1.0)) } else { Some((c, 1.0)) }; }
    let thin = (0.055f32).max(0.7 / p.len);
    if (-1.1..0.4).contains(&u) && v.abs() < thin { return Some((c, 1.0)); }
    if (-0.8..0.3).contains(&u) && v.abs() < 0.34 * (0.45 + (u + 0.8) * 0.5) && ((u + v.abs() * 0.4) * 11.0).sin() > 0.45 { return Some((c, 0.95)); }
    if (-1.5..-1.05).contains(&u) && v.abs() < (-u - 0.98) * 0.7 && v.abs() > (-u - 1.2) * 0.6 { return Some((c, 0.9)); }
    None
}

fn shark(u: f32, v: f32, p: &Pose) -> Paint {
    let (grey, dark) = (Rgb::hex(0x8d9fae), Rgb::hex(0x5d6f80));
    let v = v - wag(u, p.t, 0.22);
    let h = 0.25 * (1.0 - u * u).max(0.0).powf(0.5) * (1.0 - 0.45 * (-u).max(0.0)) + 0.012;
    let jaw = p.mouth * 0.16;
    if (0.52..0.97).contains(&u) && v > 0.03 && v < 0.05 + jaw * ((u - 0.5) * 2.4) { return Some((if v < 0.085 && ((u * 46.0).sin() > 0.0) { WHITE } else { Rgb::hex(0x7c1f2a) }, 1.0)); }
    if u.abs() < 1.0 && v < h + jaw * (u > 0.4) as u8 as f32 && v > -h {
        if (u - 0.66).powi(2) + (v + 0.07).powi(2) < 0.0022 { return Some((INK, 1.0)); }
        for g in 0..3 { if (u - 0.36 + g as f32 * 0.055 + v * 0.15).abs() < 0.011 && v.abs() < 0.1 { return Some((dark, 1.0)); } }
        return Some((if v > h * 0.28 { Rgb::hex(0xe9eef0) } else { grey.scale(1.0 + v * 0.8) }, 1.0));
    }
    if (-0.2..0.24).contains(&u) && v < 0.0 && v > -h - 0.38 * (0.24 - u).min(0.3) / 0.3 * ((u + 0.2) * 4.5).min(1.0) { return Some((dark, 1.0)); }
    if (0.0..0.36).contains(&u) && v > 0.0 && v < h + (0.36 - u) * 0.75 && u > (v - h) * 0.7 { return Some((dark, 1.0)); }
    if (-1.55..-0.88).contains(&u) { let s = -u - 0.86; let up = v < 0.0; let w = s * if up { 0.95 } else { 0.6 } + 0.03; if v.abs() < w && v.abs() > (s - 0.3) * if up { 1.0 } else { 0.95 } { return Some((dark, 1.0)); } }
    None
}

fn krill(c: &mut Canvas, p: Pose, water: Rgb) {
    let col = Rgb::hsl(0.05 + (p.seed % 7) as f32 * 0.012, 0.75, 0.74).mix(water, 0.25);
    let d = if p.face < 0.0 { -1 } else { 1 };
    let (x, y) = (p.x as i32, p.y as i32);
    c.blend(x, y, col, 0.95 * p.alpha);
    c.blend(x - d, y + ((p.t * 2.0).sin() > 0.0) as i32, col, 0.55 * p.alpha);
}

#[cfg(test)]
mod tests {
    use super::*;
    fn pose(len: f32) -> Pose { Pose { x: 40.0, y: 30.0, len, face: 1.0, t: 0.3, seed: 99, heat: 0.0, roll: 0.0, alpha: 1.0, depth: 0.0, mouth: 0.5 } }

    #[test]
    fn names_get_the_right_animal() {
        assert_eq!(species("zsh", 9 << 20, false), Kind::Shell);
        assert_eq!(species("cargo", 9 << 20, false), Kind::Crab);
        assert_eq!(species("python3.12", 9 << 20, false), Kind::Eel);
        assert_eq!(species("dockerd", 9 << 20, false), Kind::Whale);
        assert_eq!(species("fish", 9 << 20, false), Kind::Fish);      // the fish shell is a fish
        assert_eq!(species("agetty", 1 << 20, false), Kind::Krill);
        assert_eq!(species("zsh", 0, true), Kind::Bones);
    }
    #[test]
    fn more_memory_is_a_longer_fish() {
        let mut last = 0.0;
        for mb in [6u64, 20, 80, 400, 2000, 9000] { let l = length(mb << 20, Kind::Fish); assert!(l > last); last = l; }
        assert!(last < 60.0);
    }
    #[test]
    fn every_animal_paints_something_at_every_size() {
        let water = Rgb::hex(0x2070a0);
        for kind in [Kind::Fish, Kind::Eel, Kind::Crab, Kind::Shell, Kind::Whale, Kind::Jelly, Kind::Octopus, Kind::Turtle, Kind::Krill, Kind::Bones, Kind::Shark] {
            for len in [4.0, 9.0, 20.0, 44.0] { for face in [-1.0, 0.0, 1.0] { for roll in [0.0, 3.1] {
                let mut c = Canvas::new(80, 30, true);
                for y in 0..c.h { for x in 0..c.w { c.set(x, y, water); } }
                draw(&mut c, kind, Pose { face, roll, ..pose(len) }, water);
                let n = (0..c.h).flat_map(|y| (0..c.w).map(move |x| (x, y))).filter(|&(x, y)| c.get(x, y) != water).count();
                assert!(n > 0, "{kind:?} at {len} is invisible");
                assert!(n < 80 * 60 / 2, "{kind:?} at {len} fills the tank");
            } } }
        }
    }
    #[test]
    fn animals_at_the_edge_do_not_panic() {
        let mut c = Canvas::new(10, 5, true);
        for (x, y) in [(-50.0, -50.0), (0.0, 0.0), (10.0, 10.0), (500.0, 3.0)] { draw(&mut c, Kind::Whale, Pose { x, y, ..pose(40.0) }, INK); }
    }
}
