//! The computer's own process table.
use crate::procs::{Proc, Source, Vitals};
use sysinfo::{Pid, ProcessRefreshKind, ProcessStatus, ProcessesToUpdate, Signal, System, UpdateKind};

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
    fn windows_names_lose_their_suffix() { assert_eq!(tidy("chrome.exe"), "chrome"); assert_eq!(tidy("bash"), "bash"); }
}
