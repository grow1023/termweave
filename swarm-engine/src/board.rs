//! The board: mentions, appending posts, and the post lists that `read` and `wait` answer with.

use crate::model::{Post, State, SwarmState, ENGINE};
use crate::protocol::{refuse, Refusal};
use crate::store;
use serde_json::{json, Value};

/// Default and highest `limit` of `read` (and of the posts one `wait` answer carries).
pub const DEFAULT_LIMIT: u64 = 200;
pub const MAX_LIMIT: u64 = 500;

pub fn is_name_char(c: char) -> bool {
    c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'
}

/// `@name` where `name` is one of `names`, bounded by a non-name character (or the text's edge) on both sides.
/// In order of first appearance, without duplicates. `@owner` is never a member name, so it is never a mention.
pub fn mentions(text: &str, names: &[&str]) -> Vec<String> {
    let chars: Vec<char> = text.chars().collect();
    let mut found: Vec<String> = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        let starts_mention = chars[i] == '@' && (i == 0 || !is_name_char(chars[i - 1]));
        if !starts_mention {
            i += 1;
            continue;
        }
        let start = i + 1;
        let mut end = start;
        while end < chars.len() && is_name_char(chars[end]) {
            end += 1;
        }
        let word: String = chars[start..end].iter().collect();
        if names.contains(&word.as_str()) && !found.contains(&word) {
            found.push(word);
        }
        i = end.max(i + 1);
    }
    found
}

/// Appends a post to a swarm: board file first, then memory. A post not from `engine` clears the stall.
/// Returns the post as JSON for the answer and the `post` event.
pub fn append(state: &mut State, swarm_id: &str, from: &str, text: &str, now: i64) -> Result<Value, Refusal> {
    let dir = state.dir.clone();
    let swarm = state
        .swarms
        .get_mut(swarm_id)
        .ok_or_else(|| refuse("unknown_swarm", "No swarm has that id."))?;
    let names: Vec<&str> = swarm.members.iter().filter(|m| m.is_live()).map(|m| m.name.as_str()).collect();
    let post = Post {
        seq: swarm.last_seq() + 1,
        from: from.to_string(),
        text: text.to_string(),
        mentions: mentions(text, &names),
        at: now,
    };
    store::append_post(&dir, swarm_id, &post)
        .map_err(|err| refuse("storage_error", format!("The board could not be written: {err}.")))?;
    if from != ENGINE {
        swarm.stall = None;
        swarm.notices_in_row = 0;
    }
    let value = json!(post);
    swarm.posts.push(post);
    Ok(value)
}

/// Posts with seq > `since`, oldest first, at most `limit`; only those mentioning `name` when it is given.
pub fn select(swarm: &SwarmState, since: u64, limit: u64, mentioning: Option<&str>) -> Vec<Value> {
    swarm
        .posts_after(since)
        .iter()
        .filter(|p| mentioning.is_none_or(|n| p.mentions.iter().any(|m| m == n)))
        .take(limit as usize)
        .map(|p| json!(p))
        .collect()
}

pub fn clamp_limit(limit: u64) -> u64 {
    limit.clamp(1, MAX_LIMIT)
}
