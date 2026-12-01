//! `tw-swarm serve --dir <path> [--clock-file <path>]`: the swarm engine of TermWeave.
//! Requests on stdin, answers and events on stdout, one JSON object per line. It exits 0 when stdin closes.
//! It opens no socket and no network connection; stderr carries diagnostics only.

mod board;
mod clock;
mod ids;
mod model;
mod ops;
mod protocol;
mod stall;
mod store;
mod wait;

use clock::Clock;
use model::State;
use ops::Ctx;
use protocol::{answer, emit, refuse, Reply, Req};
use serde_json::Value;
use std::io::{self, BufRead};
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex};

pub struct Engine {
    pub state: Mutex<State>,
    /// Notified after every request that may have added a post; `wait` threads sleep on it.
    pub posted: Condvar,
    pub clock: Clock,
}

const USAGE: &str = "usage: tw-swarm serve --dir <path> [--clock-file <path>]";

fn parse_args() -> Result<(PathBuf, Option<PathBuf>), String> {
    let mut args = std::env::args().skip(1);
    if args.next().as_deref() != Some("serve") {
        return Err(USAGE.to_string());
    }
    let (mut dir, mut clock_file) = (None, None);
    while let Some(flag) = args.next() {
        let value = args.next().ok_or_else(|| format!("{flag} needs a value\n{USAGE}"))?;
        match flag.as_str() {
            "--dir" => dir = Some(PathBuf::from(value)),
            "--clock-file" => clock_file = Some(PathBuf::from(value)),
            _ => return Err(format!("unknown option {flag}\n{USAGE}")),
        }
    }
    Ok((dir.ok_or_else(|| USAGE.to_string())?, clock_file))
}

fn main() {
    let (dir, clock_file) = match parse_args() {
        Ok(v) => v,
        Err(msg) => {
            eprintln!("{msg}");
            std::process::exit(2);
        }
    };
    let state = match store::load_all(&dir) {
        Ok(s) => s,
        Err(err) => {
            eprintln!("tw-swarm: cannot open the state directory {}: {err}", dir.display());
            std::process::exit(1);
        }
    };
    let engine = Arc::new(Engine {
        state: Mutex::new(state),
        posted: Condvar::new(),
        clock: Clock::new(clock_file),
    });
    let stdin = io::stdin();
    let mut line = Vec::new();
    loop {
        line.clear();
        match stdin.lock().read_until(b'\n', &mut line) {
            Ok(0) | Err(_) => break,
            Ok(_) => handle_line(&engine, &line),
        }
    }
    // stdin closed: the server is gone. Parked waits are abandoned.
    std::process::exit(0);
}

fn handle_line(engine: &Arc<Engine>, raw: &[u8]) {
    let text = String::from_utf8_lossy(raw);
    let text = text.trim();
    if text.is_empty() {
        return;
    }
    let parsed: Value = match serde_json::from_str(text) {
        Ok(v) => v,
        Err(_) => {
            let _guard = engine.state.lock().unwrap_or_else(|e| e.into_inner());
            emit(&answer(&Value::Null, Err(refuse("bad_request", "The line is not a JSON object."))));
            return;
        }
    };
    let Some(obj) = parsed.as_object() else {
        let _guard = engine.state.lock().unwrap_or_else(|e| e.into_inner());
        emit(&answer(&Value::Null, Err(refuse("bad_request", "The line is not a JSON object."))));
        return;
    };
    let id = obj.get("id").cloned().unwrap_or(Value::Null);
    let req = Req { fields: obj };
    let now = engine.clock.now();
    let mut state = engine.state.lock().unwrap_or_else(|e| e.into_inner());
    if !id.is_number() {
        emit(&answer(&id, Err(refuse("bad_request", "The request needs a number \"id\"."))));
        return;
    }
    let op = req.str("op").unwrap_or("");
    if op == "wait" {
        if let Some(reply) = wait::start(engine, &state, id.clone(), &req) {
            emit(&answer(&id, reply));
        }
        return;
    }
    let mut ctx = Ctx { state: &mut state, now, events: Vec::new() };
    let reply: Reply = match op {
        "create" => ops::create(&mut ctx, &req),
        "list" => ops::list(&mut ctx),
        "get" => ops::get(&mut ctx, &req),
        "close" => ops::close(&mut ctx, &req),
        "add" => ops::add(&mut ctx, &req),
        "remove" => ops::remove(&mut ctx, &req),
        "state" => ops::state(&mut ctx, &req),
        "post" => ops::post(&mut ctx, &req),
        "read" => ops::read(&mut ctx, &req),
        "tick" => ops::tick(&mut ctx),
        _ => Err(refuse("unknown_op", format!("The engine has no op \"{op}\"."))),
    };
    let posted = ctx.events.iter().any(|e| e["event"] == "post");
    for event in &ctx.events {
        emit(event);
    }
    emit(&answer(&id, reply));
    drop(state);
    if posted {
        engine.posted.notify_all();
    }
}
