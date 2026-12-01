//! Test harness: runs the real `tw-swarm` binary with a temp `--dir` and `--clock-file`, writes request lines to its
//! stdin and reads its stdout. Every read has a timeout, so a hang fails the test instead of blocking it. Dropping the
//! harness closes stdin, waits for the process (kills it after 5 s) and removes the temp folder, also on panic.
#![allow(dead_code)]

use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub const T0: i64 = 1_700_000_000_000;
pub const READ_TIMEOUT: Duration = Duration::from_secs(10);
static COUNTER: AtomicU64 = AtomicU64::new(0);

pub struct Engine {
    child: Option<Child>,
    stdin: Option<ChildStdin>,
    rx: Option<Receiver<Value>>,
    stderr: Arc<Mutex<String>>,
    /// Lines read while looking for something else: answers by id and events, in order.
    backlog: Vec<Value>,
    pub root: PathBuf,
    pub dir: PathBuf,
    pub clock_file: PathBuf,
    now: i64,
    next_id: u64,
}

impl Engine {
    pub fn new() -> Engine {
        let root = std::env::temp_dir().join(format!(
            "tw-swarm-test-{}-{}-{}",
            std::process::id(),
            COUNTER.fetch_add(1, Ordering::Relaxed),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .subsec_nanos()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let mut e = Engine {
            child: None,
            stdin: None,
            rx: None,
            stderr: Arc::new(Mutex::new(String::new())),
            backlog: Vec::new(),
            dir: root.join("swarms"),
            clock_file: root.join("clock"),
            root,
            now: T0,
            next_id: 1,
        };
        e.set_clock(T0);
        e.spawn();
        e
    }

    fn spawn(&mut self) {
        let mut child = Command::new(env!("CARGO_BIN_EXE_tw-swarm"))
            .arg("serve")
            .arg("--dir")
            .arg(&self.dir)
            .arg("--clock-file")
            .arg(&self.clock_file)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .expect("start tw-swarm");
        let stdout = child.stdout.take().unwrap();
        let (tx, rx) = channel();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines() {
                let Ok(line) = line else { break };
                let value: Value = serde_json::from_str(&line)
                    .unwrap_or_else(|_| panic!("stdout line is not JSON: {line}"));
                if tx.send(value).is_err() {
                    break;
                }
            }
        });
        let stderr = child.stderr.take().unwrap();
        let sink = Arc::clone(&self.stderr);
        std::thread::spawn(move || {
            for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                let mut s = sink.lock().unwrap();
                s.push_str(&line);
                s.push('\n');
            }
        });
        self.stdin = child.stdin.take();
        self.rx = Some(rx);
        self.child = Some(child);
        self.backlog.clear();
    }

    pub fn set_clock(&mut self, ms: i64) {
        self.now = ms;
        std::fs::write(&self.clock_file, ms.to_string()).unwrap();
    }

    pub fn advance(&mut self, ms: i64) {
        let now = self.now + ms;
        self.set_clock(now);
    }

    pub fn now(&self) -> i64 {
        self.now
    }

    pub fn send_raw(&mut self, line: &str) {
        let stdin = self.stdin.as_mut().expect("stdin open");
        stdin.write_all(line.as_bytes()).unwrap();
        stdin.write_all(b"\n").unwrap();
        stdin.flush().unwrap();
    }

    /// Sends `{"id": <new>, "op": op, ...fields}` and returns the id.
    pub fn send(&mut self, op: &str, fields: Value) -> u64 {
        let id = self.next_id;
        self.next_id += 1;
        let mut obj = fields.as_object().cloned().unwrap_or_default();
        obj.insert("id".into(), json!(id));
        obj.insert("op".into(), json!(op));
        self.send_raw(&Value::Object(obj).to_string());
        id
    }

    fn recv(&mut self, timeout: Duration) -> Option<Value> {
        match self.rx.as_ref().unwrap().recv_timeout(timeout) {
            Ok(v) => Some(v),
            Err(RecvTimeoutError::Timeout) => None,
            Err(RecvTimeoutError::Disconnected) => panic!("tw-swarm closed stdout; stderr: {}", self.stderr()),
        }
    }

    /// The answer with this id; waits up to `timeout`.
    pub fn answer_within(&mut self, id: u64, timeout: Duration) -> Option<Value> {
        if let Some(i) = self.backlog.iter().position(|v| v["id"] == json!(id)) {
            return Some(self.backlog.remove(i));
        }
        let deadline = Instant::now() + timeout;
        loop {
            let left = deadline.saturating_duration_since(Instant::now());
            let v = self.recv(left)?;
            if v["id"] == json!(id) {
                return Some(v);
            }
            self.backlog.push(v);
        }
    }

    pub fn answer(&mut self, id: u64) -> Value {
        self.answer_within(id, READ_TIMEOUT)
            .unwrap_or_else(|| panic!("no answer for id {id}; stderr: {}", self.stderr()))
    }

    /// The next stdout line (for answers that carry `"id": null`).
    pub fn next_line(&mut self) -> Value {
        if !self.backlog.is_empty() {
            return self.backlog.remove(0);
        }
        self.recv(READ_TIMEOUT).expect("a line on stdout")
    }

    pub fn req(&mut self, op: &str, fields: Value) -> Value {
        let id = self.send(op, fields);
        self.answer(id)
    }

    pub fn ok(&mut self, op: &str, fields: Value) -> Value {
        let a = self.req(op, fields.clone());
        assert_eq!(a["ok"], json!(true), "{op} {fields} was refused: {a}");
        a
    }

    pub fn refused(&mut self, op: &str, fields: Value, code: &str) {
        let a = self.req(op, fields.clone());
        assert_eq!(a["ok"], json!(false), "{op} {fields} should be refused: {a}");
        assert_eq!(a["code"], json!(code), "{op} {fields}: {a}");
        assert!(a["message"].as_str().is_some_and(|m| !m.is_empty()), "message missing: {a}");
    }

    /// Events read so far (lines without `id`), removed from the backlog. Reads what is already on stdout.
    pub fn take_events(&mut self) -> Vec<Value> {
        while let Some(v) = self.recv(Duration::from_millis(50)) {
            self.backlog.push(v);
        }
        let (events, rest): (Vec<Value>, Vec<Value>) =
            self.backlog.drain(..).partition(|v| v.get("id").is_none());
        self.backlog = rest;
        events
    }

    /// Waits up to 5 s for `needle` on stderr: the reader thread may lag behind stdout.
    pub fn stderr_has(&self, needle: &str) -> bool {
        let deadline = Instant::now() + Duration::from_secs(5);
        while Instant::now() < deadline {
            if self.stderr().contains(needle) {
                return true;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        false
    }

    pub fn stderr(&self) -> String {
        self.stderr.lock().unwrap().clone()
    }

    /// Closes stdin and waits for the process to end on its own (fails after 5 s).
    pub fn close(&mut self) -> ExitStatus {
        self.stdin.take();
        let mut child = self.child.take().expect("running");
        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            if let Some(status) = child.try_wait().unwrap() {
                // Let the stderr reader finish.
                std::thread::sleep(Duration::from_millis(20));
                return status;
            }
            if Instant::now() > deadline {
                let _ = child.kill();
                let _ = child.wait();
                panic!("tw-swarm did not exit after stdin closed");
            }
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    /// Ends the process and starts a new one on the same folder.
    pub fn restart(&mut self) {
        let status = self.close();
        assert!(status.success(), "exit status {status:?}");
        self.stderr = Arc::new(Mutex::new(String::new()));
        self.spawn();
    }

    /// Starts a new process after `close` (for tests that change files while the engine is down).
    pub fn restart_after_close(&mut self) {
        assert!(self.child.is_none(), "close first");
        self.stderr = Arc::new(Mutex::new(String::new()));
        self.spawn();
    }

    // Shorthands.

    pub fn create(&mut self, title: &str) -> String {
        let a = self.ok("create", json!({"title": title, "project": "/work/project"}));
        a["swarm"]["id"].as_str().unwrap().to_string()
    }

    pub fn add(&mut self, swarm: &str, name: &str, role: &str) -> Value {
        self.ok("add", json!({"swarm": swarm, "name": name, "role": role, "bot_id": format!("bot-{name}"), "brief": format!("{name} does its part")}))
    }

    pub fn set_state(&mut self, swarm: &str, name: &str, state: &str) -> Value {
        self.ok("state", json!({"swarm": swarm, "name": name, "state": state}))
    }

    pub fn post(&mut self, swarm: &str, from: &str, text: &str) -> Value {
        self.ok("post", json!({"swarm": swarm, "from": from, "text": text}))["post"].clone()
    }

    pub fn get(&mut self, swarm: &str) -> Value {
        self.ok("get", json!({"swarm": swarm}))["swarm"].clone()
    }

    pub fn read_all(&mut self, swarm: &str) -> Vec<Value> {
        self.ok("read", json!({"swarm": swarm, "limit": 500}))["posts"].as_array().unwrap().clone()
    }
}

impl Drop for Engine {
    fn drop(&mut self) {
        self.stdin.take();
        if let Some(mut child) = self.child.take() {
            let deadline = Instant::now() + Duration::from_secs(5);
            while child.try_wait().ok().flatten().is_none() && Instant::now() < deadline {
                std::thread::sleep(Duration::from_millis(10));
            }
            let _ = child.kill();
            let _ = child.wait();
        }
        let _ = std::fs::remove_dir_all(&self.root);
    }
}
