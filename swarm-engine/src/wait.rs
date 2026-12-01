//! `wait`: answers at once when matching posts exist, else on a later matching post or at the timeout.
//! A waiting request runs on its own thread, so other requests keep being answered.
//! The timeout is measured on the real monotonic clock: the clock file only stamps posts and states.

use crate::board::{self, DEFAULT_LIMIT};
use crate::ops::swarm_ref;
use crate::protocol::{answer, emit, fields, refuse, Reply, Req};
use crate::Engine;
use serde_json::{json, Value};
use std::sync::Arc;
use std::time::{Duration, Instant};

pub const MAX_TIMEOUT_MS: u64 = 600_000;
/// Used when the caller sends no `timeout_ms`.
pub const DEFAULT_TIMEOUT_MS: u64 = 60_000;

struct Query {
    swarm: String,
    name: String,
    since: u64,
    mentions_only: bool,
}

impl Query {
    /// The answer when matching posts exist now.
    fn ready_in(&self, state: &crate::model::State) -> Option<Reply> {
        let swarm = state.swarms.get(&self.swarm)?;
        let filter = self.mentions_only.then_some(self.name.as_str());
        let posts = board::select(swarm, self.since, DEFAULT_LIMIT, filter);
        if posts.is_empty() {
            return None;
        }
        Some(Ok(reply(posts, swarm.last_seq(), false)))
    }
}

fn reply(posts: Vec<Value>, last_seq: u64, timed_out: bool) -> serde_json::Map<String, Value> {
    fields(vec![
        ("posts", Value::Array(posts)),
        ("last_seq", json!(last_seq)),
        ("timed_out", Value::Bool(timed_out)),
    ])
}

/// Checks the request under the state lock. `Ok(Some)` answers now; `Ok(None)` means a thread must wait.
pub fn start(engine: &Arc<Engine>, state: &crate::model::State, id: Value, req: &Req) -> Option<Reply> {
    let parsed = (|| {
        let swarm = swarm_ref(state, req)?;
        let name = req.str("name").unwrap_or("");
        if swarm.member(name).is_none() {
            return Err(refuse("unknown_member", "The swarm has no member with that name."));
        }
        let query = Query {
            swarm: swarm.meta.id.clone(),
            name: name.to_string(),
            since: req.uint("since", 0)?,
            mentions_only: req.bool("mentions_only")?,
        };
        let timeout = req.uint("timeout_ms", DEFAULT_TIMEOUT_MS)?.min(MAX_TIMEOUT_MS);
        Ok((query, timeout))
    })();
    let (query, timeout) = match parsed {
        Ok(v) => v,
        Err(r) => return Some(Err(r)),
    };
    if let Some(ready) = query.ready_in(state) {
        return Some(ready);
    }
    if timeout == 0 {
        return Some(Ok(reply(Vec::new(), state.swarms[&query.swarm].last_seq(), true)));
    }
    let engine = Arc::clone(engine);
    std::thread::spawn(move || park(engine, id, query, Duration::from_millis(timeout)));
    None
}

/// Sleeps on the condition variable until a matching post or the deadline, then answers.
fn park(engine: Arc<Engine>, id: Value, query: Query, timeout: Duration) {
    let deadline = Instant::now() + timeout;
    let mut state = engine.state.lock().unwrap_or_else(|e| e.into_inner());
    loop {
        if let Some(ready) = query.ready_in(&state) {
            emit(&answer(&id, ready));
            return;
        }
        let now = Instant::now();
        if now >= deadline {
            let last_seq = state.swarms.get(&query.swarm).map(|s| s.last_seq()).unwrap_or(0);
            emit(&answer(&id, Ok(reply(Vec::new(), last_seq, true))));
            return;
        }
        state = engine
            .posted
            .wait_timeout(state, deadline - now)
            .unwrap_or_else(|e| e.into_inner())
            .0;
    }
}
