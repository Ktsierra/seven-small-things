//! Where fish come from: the real process table, or a made-up one for `--demo`.
use sysinfo::{Pid, ProcessRefreshKind, ProcessStatus, ProcessesToUpdate, Signal, System, UpdateKind};

#[derive(Clone, Debug, PartialEq)]
pub struct Proc {
    pub pid: u32,
    pub parent: u32,
    pub name: String,
    pub cmd: String,
    /// Percent of one core, so it can go past 100.
    pub cpu: f32,
    /// Bytes.
    pub mem: u64,
    pub age: u64,
    pub zombie: bool,
}

#[derive(Clone, Debug, Default)]
pub struct Vitals { pub host: String, pub cpu: f32, pub mem_used: u64, pub mem_total: u64, pub uptime: u64 }

pub trait Source {
    fn poll(&mut self) -> (Vec<Proc>, Vitals);
    /// Ask nicely (`force == false`) or not. Returns a reason if it can't be done.
    fn kill(&mut self, pid: u32, force: bool) -> Result<(), String>;
}

pub struct Real { sys: System, me: u32 }

impl Real {
    pub fn new() -> Result<Real, String> { Ok(Real { sys: System::new().map_err(|e| e.to_string())?, me: std::process::id() }) }
}

impl Source for Real {
    fn poll(&mut self) -> (Vec<Proc>, Vitals) {
        self.sys.refresh_cpu_usage();
        self.sys.refresh_memory();
        self.sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_cpu().with_memory().with_cmd(UpdateKind::OnlyIfNotSet).without_tasks());
        let procs = self.sys.processes().iter().filter(|(_, p)| p.thread_kind().is_none()).map(|(pid, p)| {
            let cmd = p.cmd().iter().map(|s| s.to_string_lossy()).collect::<Vec<_>>().join(" ");
            Proc {
                pid: pid.as_u32(), parent: p.parent().map_or(0, |p| p.as_u32()), name: tidy(&p.name().to_string_lossy()), cmd,
                cpu: p.cpu_usage(), mem: p.memory(), age: p.run_time(), zombie: p.status() == ProcessStatus::Zombie,
            }
        }).filter(|p| p.zombie || p.mem > 0).collect();       // kernel threads have no memory of their own
        let v = Vitals { host: System::host_name().unwrap_or_default(), cpu: self.sys.global_cpu_usage(), mem_used: self.sys.used_memory(), mem_total: self.sys.total_memory(), uptime: System::uptime().unwrap_or(0) };
        (procs, v)
    }
    fn kill(&mut self, pid: u32, force: bool) -> Result<(), String> {
        if pid <= 1 || pid == 4 && cfg!(windows) { return Err("That one runs the whole tank.".into()); }
        if pid == self.me { return Err("That's this program. Press q instead.".into()); }
        let p = self.sys.process(Pid::from_u32(pid)).ok_or("It already left.")?;
        // Windows has no polite signal, so there both ways end the process.
        let sent = if force { p.kill() } else { p.kill_with(Signal::Term).unwrap_or_else(|| p.kill()) };
        if sent { Ok(()) } else { Err("Not allowed. It belongs to another user.".into()) }
    }
}

fn tidy(n: &str) -> String { n.strip_suffix(".exe").or_else(|| n.strip_suffix(".EXE")).unwrap_or(n).to_string() }

/// A believable developer's laptop. Deterministic, so recordings and tests repeat.
pub struct Demo { procs: Vec<Proc>, base: Vec<f32>, tick: u32, rng: Rng, next: u32, stubborn: Option<u32> }

pub struct Rng(pub u64);
impl Rng {
    pub fn f(&mut self) -> f32 { self.0 ^= self.0 << 13; self.0 ^= self.0 >> 7; self.0 ^= self.0 << 17; ((self.0 >> 24) & 0xff_ffff) as f32 / 16_777_216.0 }
    pub fn range(&mut self, a: f32, b: f32) -> f32 { a + (b - a) * self.f() }
}

impl Demo {
    pub fn new() -> Demo {
        let mut d = Demo { procs: vec![], base: vec![], tick: 0, rng: Rng(0x5eed_cafe_f00d), next: 300, stubborn: None };
        let list: &[(&str, usize, f32, f32, &str)] = &[
            ("chrome", 13, 260.0, 3.0, "/opt/google/chrome/chrome --type=renderer"), ("code", 6, 330.0, 4.0, "/usr/share/code/code --type=utility"),
            ("node", 4, 210.0, 16.0, "node server.js --watch"), ("python3", 3, 160.0, 9.0, "python3 train.py --epochs 40"), ("rust-analyzer", 1, 1900.0, 38.0, "rust-analyzer"),
            ("cargo", 1, 90.0, 12.0, "cargo build --release"), ("dockerd", 1, 780.0, 5.0, "/usr/bin/dockerd -H fd://"), ("containerd", 1, 120.0, 1.0, "/usr/bin/containerd"),
            ("postgres", 7, 48.0, 0.8, "postgres: checkpointer"), ("bash", 4, 6.0, 0.0, "-bash"), ("zsh", 2, 9.0, 0.0, "-zsh"), ("spotify", 1, 420.0, 6.0, "/snap/bin/spotify"),
            ("slack", 3, 390.0, 2.0, "/usr/lib/slack/slack"), ("firefox", 1, 1400.0, 11.0, "/usr/lib/firefox/firefox"), ("redis-server", 1, 14.0, 0.6, "redis-server *:6379"),
            ("nginx", 3, 8.0, 0.2, "nginx: worker process"), ("sshd", 2, 7.0, 0.0, "sshd: listener"), ("systemd", 1, 12.0, 0.1, "/sbin/init"), ("ffmpeg", 1, 230.0, 145.0, "ffmpeg -i holiday.mov -c:v libx265 out.mp4"),
            ("cron", 1, 3.0, 0.0, "/usr/sbin/cron -f"), ("dbus-daemon", 2, 5.0, 0.1, "dbus-daemon --session"), ("kubelet", 1, 95.0, 4.0, "/usr/bin/kubelet"), ("vim", 1, 21.0, 0.3, "vim notes.md"), ("pipewire", 2, 16.0, 1.1, "/usr/bin/pipewire"),
        ];
        for &(name, n, mb, cpu, cmd) in list { for _ in 0..n { d.spawn(name, mb, cpu, cmd); } }
        for _ in 0..26 { let mb = d.rng.range(0.6, 4.0); let i = (d.rng.f() * 6.0) as usize; d.spawn(["kworker", "agetty", "acpid", "rtkit", "udevd", "polkitd"][i], mb, 0.0, ""); }
        d.spawn("defunct-job", 0.0, 0.0, ""); d.procs.last_mut().unwrap().zombie = true;
        d
    }
    fn spawn(&mut self, name: &str, mb: f32, cpu: f32, cmd: &str) {
        self.next += 1 + (self.rng.f() * 40.0) as u32;
        let k = self.rng.range(0.45, 1.6);
        self.base.push(cpu * self.rng.range(0.3, 1.5));
        let age = (self.rng.f() * 90_000.0) as u64;
        self.procs.push(Proc { pid: self.next, parent: 1, name: name.into(), cmd: cmd.into(), cpu, mem: (mb * k * 1_048_576.0) as u64, age, zombie: false });
    }
}

impl Source for Demo {
    fn poll(&mut self) -> (Vec<Proc>, Vitals) {
        self.tick += 1;
        if self.tick % 4 == 2 { let mb = self.rng.range(4.0, 60.0); let n = ["git", "eslint", "tsc", "curl", "make"][(self.rng.f() * 5.0) as usize]; self.spawn(n, mb, 45.0, "a short-lived job"); let p = self.procs.last_mut().unwrap(); p.age = 0; }
        let short = ["git", "eslint", "tsc", "curl", "make"];
        let mut i = 0;
        while i < self.procs.len() {
            self.procs[i].age += 1;
            if short.contains(&self.procs[i].name.as_str()) && self.procs[i].age > 9 { self.procs.remove(i); self.base.remove(i); continue; }
            let j = self.rng.range(0.4, 1.6);
            let p = &mut self.procs[i];
            p.cpu += (self.base[i] * j - p.cpu) * 0.5;
            i += 1;
        }
        let used: u64 = self.procs.iter().map(|p| p.mem).sum::<u64>() / 2 + (2 << 30);
        let cpu = self.procs.iter().map(|p| p.cpu).sum::<f32>() / 8.0;
        (self.procs.clone(), Vitals { host: "demo-tank".into(), cpu: cpu.min(100.0), mem_used: used.min(15 << 30), mem_total: 16 << 30, uptime: 266_400 + self.tick as u64 })
    }
    fn kill(&mut self, pid: u32, force: bool) -> Result<(), String> {
        let i = self.procs.iter().position(|p| p.pid == pid).ok_or("It already left.")?;
        if self.procs[i].name == "systemd" { return Err("That one runs the whole tank.".into()); }
        if self.procs[i].name == "vim" && !force { self.stubborn = Some(pid); return Ok(()); }      // of course it doesn't quit
        self.procs.remove(i); self.base.remove(i);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_real_table_contains_this_test() {
        let mut r = Real::new().unwrap();
        let (p, v) = r.poll();
        assert!(p.iter().any(|p| p.pid == std::process::id()));
        assert!(v.mem_total > 0);
        assert!(r.kill(std::process::id(), true).is_err(), "must not end itself");
        assert!(r.kill(1, true).is_err(), "must not end init");
    }
    #[test]
    fn a_real_process_can_be_ended() {
        let mut child = std::process::Command::new(if cfg!(windows) { "timeout" } else { "sleep" }).arg("60").spawn().unwrap();
        let mut r = Real::new().unwrap();
        r.poll();
        r.kill(child.id(), false).unwrap();
        assert!(!child.wait().unwrap().success());
    }
    #[test]
    fn demo_is_repeatable_and_kills_work() {
        let (mut a, mut b) = (Demo::new(), Demo::new());
        assert_eq!(a.poll().0, b.poll().0);
        let pid = a.poll().0.iter().find(|p| p.name == "spotify").unwrap().pid;
        a.kill(pid, false).unwrap();
        assert!(!a.poll().0.iter().any(|p| p.pid == pid));
    }
    #[test]
    fn windows_names_lose_their_suffix() { assert_eq!(tidy("chrome.exe"), "chrome"); assert_eq!(tidy("bash"), "bash"); }
}
