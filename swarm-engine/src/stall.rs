//! Stall detection, run on `tick`.
//!
//! Contract rule 4 says "no stall notice was posted since the newest post that is not from `engine`", and the next
//! paragraph allows up to 3 notices in a row. Read together, the engine takes rule 4 as: the previous notice must
//! itself be older than 180 s (rule 3 already demands that of the newest post), and at most `MAX_IN_ROW` notices
//! follow one non-engine post. `may_notice_again` is the one place that holds this reading.

use crate::board;
use crate::model::{Post, Stall, State, SwarmState, ENGINE};
use serde_json::{json, Value};

pub const QUIET_MS: i64 = 180_000;
pub const MAX_IN_ROW: u32 = 3;
const NOTICE_PREFIX: &str = "[stall] @";
const NOTICE_TAIL: &str = " nobody is working and the job is not marked done. Say what is left or say it is done.";

fn older(at: i64, now: i64) -> bool {
    now - at > QUIET_MS
}

/// Rule 4 as the engine reads it (see the module comment).
fn may_notice_again(swarm: &SwarmState) -> bool {
    swarm.notices_in_row < MAX_IN_ROW
}

/// Rules 1-4. Returns the member the notice goes to when the swarm is stalled.
pub fn stalled_to(swarm: &SwarmState, now: i64) -> Option<String> {
    // 1. open, with at least one member that is not stopped.
    if swarm.is_closed() {
        return None;
    }
    let live: Vec<_> = swarm.members.iter().filter(|m| m.is_live()).collect();
    if live.is_empty() {
        return None;
    }
    // 2. every live member is resting (asking waits on the owner: not a stall).
    if live.iter().any(|m| m.state != "resting") {
        return None;
    }
    // 3. the newest post (or, on an empty board, the swarm's creation) and every live state_at are older than 180 s.
    let newest = swarm.posts.last().map(|p| p.at).unwrap_or(swarm.meta.created_at);
    if !older(newest, now) || live.iter().any(|m| !older(m.state_at, now)) {
        return None;
    }
    // 4. and the limit of notices in a row.
    if !may_notice_again(swarm) {
        return None;
    }
    // to: the live coordinator, else the live member that posted last, else the live member that joined first.
    if let Some(c) = live.iter().find(|m| m.role == "coordinator") {
        return Some(c.name.clone());
    }
    let last_poster = swarm
        .posts
        .iter()
        .rev()
        .find_map(|p| live.iter().find(|m| m.name == p.from));
    if let Some(m) = last_poster {
        return Some(m.name.clone());
    }
    live.iter().min_by_key(|m| m.joined_at).map(|m| m.name.clone())
}

pub fn notice_text(to: &str) -> String {
    format!("{NOTICE_PREFIX}{to}{NOTICE_TAIL}")
}

/// Runs one tick over every swarm. Posts each notice and returns `{swarm, stall}` pairs and the events to emit.
pub fn tick(state: &mut State, now: i64) -> (Vec<Value>, Vec<Value>) {
    let found: Vec<(String, String)> = state
        .swarms
        .values()
        .filter_map(|s| stalled_to(s, now).map(|to| (s.meta.id.clone(), to)))
        .collect();
    let mut stalls = Vec::new();
    let mut events = Vec::new();
    for (id, to) in found {
        let post = match board::append(state, &id, ENGINE, &notice_text(&to), now) {
            Ok(post) => post,
            Err(r) => {
                eprintln!("tw-swarm: {id}: the stall notice was not posted: {}", r.message);
                continue;
            }
        };
        let swarm = state.swarms.get_mut(&id).expect("swarm exists");
        let stall = Stall {
            seq: swarm.last_seq(),
            to,
            at: now,
        };
        swarm.stall = Some(stall.clone());
        swarm.notices_in_row += 1;
        events.push(json!({"event": "post", "swarm": id, "post": post}));
        events.push(json!({"event": "stall", "swarm": id, "stall": stall}));
        stalls.push(json!({"swarm": id, "stall": stall}));
    }
    (stalls, events)
}

/// Rebuilds `stall` and the count of notices in a row from a loaded board: both live only in memory.
pub fn rebuild(posts: &[Post]) -> (Option<Stall>, u32) {
    let mut stall = None;
    let mut in_row = 0;
    for p in posts {
        if p.from != ENGINE {
            stall = None;
            in_row = 0;
        } else if let Some(rest) = p.text.strip_prefix(NOTICE_PREFIX) {
            let to = p
                .mentions
                .first()
                .cloned()
                .unwrap_or_else(|| rest.split(' ').next().unwrap_or("").to_string());
            stall = Some(Stall { seq: p.seq, to, at: p.at });
            in_row += 1;
        }
    }
    (stall, in_row)
}
