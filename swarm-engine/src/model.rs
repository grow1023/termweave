//! The swarm's shapes, as `shared/swarm.ts` names them, and the engine's in-memory state.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::PathBuf;

/// `SWARM_LIMITS` in `shared/swarm.ts`.
pub const MAX_MEMBERS: usize = 6;
pub const MAX_TITLE_CHARS: usize = 80;
pub const MAX_BRIEF_CHARS: usize = 4000;
pub const MAX_POST_CHARS: usize = 8000;
pub const MAX_NAME_CHARS: usize = 24;
/// Not in `SWARM_LIMITS`: a guard so a project path cannot grow without bound.
pub const MAX_PROJECT_CHARS: usize = 4096;

/// The two senders that are not members.
pub const OWNER: &str = "owner";
pub const ENGINE: &str = "engine";

pub const STATES: [&str; 4] = ["working", "resting", "asking", "stopped"];
pub const ROLES: [&str; 3] = ["coordinator", "worker", "verifier"];

/// `<swarm_id>/swarm.json`.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SwarmMeta {
    pub id: String,
    pub title: String,
    pub project: String,
    pub created_at: i64,
    pub closed_at: Option<i64>,
}

/// One entry of `<swarm_id>/members.json`.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Member {
    pub name: String,
    pub role: String,
    pub bot_id: String,
    pub state: String,
    pub brief: String,
    pub joined_at: i64,
    pub state_at: i64,
    pub read_seq: u64,
}

impl Member {
    pub fn is_live(&self) -> bool {
        self.state != "stopped"
    }
}

/// One line of `<swarm_id>/board.jsonl`.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Post {
    pub seq: u64,
    pub from: String,
    pub text: String,
    pub mentions: Vec<String>,
    pub at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Stall {
    pub seq: u64,
    pub to: String,
    pub at: i64,
}

/// One swarm as the engine holds it in memory.
pub struct SwarmState {
    pub meta: SwarmMeta,
    pub members: Vec<Member>,
    pub posts: Vec<Post>,
    /// The last stall notice, cleared by a later post that is not from `engine`.
    pub stall: Option<Stall>,
    /// Stall notices posted since the newest post that is not from `engine`.
    pub notices_in_row: u32,
}

impl SwarmState {
    pub fn last_seq(&self) -> u64 {
        self.posts.last().map(|p| p.seq).unwrap_or(0)
    }

    pub fn is_closed(&self) -> bool {
        self.meta.closed_at.is_some()
    }

    pub fn member(&self, name: &str) -> Option<&Member> {
        self.members.iter().find(|m| m.name == name)
    }

    pub fn live_member(&self, name: &str) -> Option<&Member> {
        self.member(name).filter(|m| m.is_live())
    }

    /// The `Swarm` shape of `shared/swarm.ts`.
    pub fn to_json(&self) -> Value {
        json!({
            "id": self.meta.id,
            "title": self.meta.title,
            "project": self.meta.project,
            "created_at": self.meta.created_at,
            "closed_at": self.meta.closed_at,
            "members": self.members,
            "last_seq": self.last_seq(),
            "stall": self.stall,
        })
    }

    /// Posts with seq > `since`, oldest first. Seqs are sorted, so a binary search finds the start.
    pub fn posts_after(&self, since: u64) -> &[Post] {
        let start = self.posts.partition_point(|p| p.seq <= since);
        &self.posts[start..]
    }
}

/// Everything the engine knows. One mutex guards it.
pub struct State {
    pub dir: PathBuf,
    pub swarms: BTreeMap<String, SwarmState>,
}
