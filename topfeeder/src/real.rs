//! The computer's own process table.
use crate::procs::{Id, No, Proc, Source, Vitals};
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
                id: Id { pid: pid.as_u32(), born: p.start_time() }, parent: p.parent().map_or(0, |p| p.as_u32()), name: tidy(&p.name().to_string_lossy()), cmd,
                cpu: p.cpu_usage(), mem: p.memory(), age: p.run_time(), zombie: p.status() == ProcessStatus::Zombie,
            }
        }).filter(|p| p.zombie || p.mem > 0).collect();       // kernel threads have no memory of their own
        let v = Vitals { host: System::host_name().unwrap_or_default(), cpu: self.sys.global_cpu_usage(), mem_used: self.sys.used_memory(), mem_total: self.sys.total_memory(), uptime: System::uptime().unwrap_or(0) };
        (procs, v)
    }
    fn kill(&mut self, id: Id, force: bool) -> Result<(), No> {
        if id.pid <= 1 || id.pid == 4 && cfg!(windows) { return Err(No::Because("That one runs the whole tank.")); }
        if id.pid == self.me { return Err(No::Because("That's this program. Press q instead.")); }
        // look again right before acting: the number may have a new owner by now
        let sent = {
            let p = self.look(id).ok_or(No::Gone)?;
            // Windows has no polite signal, so there both ways end the process.
            if force { p.kill() } else { p.kill_with(Signal::Term).unwrap_or_else(|| p.kill()) }
        };
        if sent { Ok(()) } else if self.look(id).is_none() { Err(No::Gone) } else { Err(No::Because("Not allowed. It belongs to another user.")) }
    }
}

impl Real {
    /// This exact process, if it's still there.
    fn look(&mut self, id: Id) -> Option<&sysinfo::Process> {
        let pid = Pid::from_u32(id.pid);
        self.sys.refresh_processes_specifics(ProcessesToUpdate::Some(&[pid]), true, ProcessRefreshKind::nothing().without_tasks());
        self.sys.process(pid).filter(|p| p.start_time() == id.born)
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
        let me = p.iter().find(|p| p.id.pid == std::process::id()).expect("this test is a process").id;
        assert!(v.mem_total > 0);
        assert!(r.kill(me, true).is_err(), "must not end itself");
        assert!(r.kill(Id { pid: 1, born: 0 }, true).is_err(), "must not end init");
    }
    #[test]
    fn a_real_process_can_be_ended() {
        // Windows' own "timeout" quits at once when there's no keyboard, as on a build server
        let (wait, args): (_, &[&str]) = if cfg!(windows) { ("ping", &["-n", "60", "127.0.0.1"]) } else { ("sleep", &["60"]) };
        let mut child = std::process::Command::new(wait).args(args).stdout(std::process::Stdio::null()).spawn().unwrap();
        let mut r = Real::new().unwrap();
        let id = r.poll().0.iter().find(|p| p.id.pid == child.id()).unwrap().id;
        // somebody else had this number before: hands off the new owner
        assert_eq!(r.kill(Id { born: id.born - 1, ..id }, true), Err(No::Gone));
        assert!(child.try_wait().unwrap().is_none(), "ended a stranger");
        r.kill(id, false).unwrap();
        assert!(!child.wait().unwrap().success());
        assert_eq!(r.kill(id, true), Err(No::Gone));
    }
    #[test]
    fn windows_names_lose_their_suffix() { assert_eq!(tidy("chrome.exe"), "chrome"); assert_eq!(tidy("bash"), "bash"); }
}
