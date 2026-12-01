//! The engine's clock. Callers never send `now`; tests point `--clock-file` at a file that holds ms since the epoch.

use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

pub struct Clock {
    file: Option<PathBuf>,
}

impl Clock {
    pub fn new(file: Option<PathBuf>) -> Self {
        Clock { file }
    }

    /// ms since the epoch. The clock file is re-read on every call; when it cannot be read or parsed, the
    /// system clock is used and the reason goes to stderr.
    pub fn now(&self) -> i64 {
        if let Some(path) = &self.file {
            match fs::read_to_string(path) {
                Ok(text) => match text.trim().parse::<i64>() {
                    Ok(ms) => return ms,
                    Err(_) => eprintln!("tw-swarm: the clock file does not hold a whole number; using the system clock"),
                },
                Err(err) => eprintln!("tw-swarm: cannot read the clock file ({err}); using the system clock"),
            }
        }
        system_ms()
    }
}

pub fn system_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}
