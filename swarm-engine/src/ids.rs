//! Swarm ids: `sw-` plus 8 lowercase hex characters.
//!
//! The standard library has no random number source, but `RandomState` is seeded randomly per process and per
//! instance, so hashing the time and a counter with a fresh one gives unpredictable bits without another crate.

use crate::clock::system_ms;
use crate::model::State;
use std::collections::hash_map::RandomState;
use std::hash::{BuildHasher, Hasher};
use std::sync::atomic::{AtomicU64, Ordering};

static COUNTER: AtomicU64 = AtomicU64::new(0);

fn random_u32() -> u32 {
    let mut hasher = RandomState::new().build_hasher();
    hasher.write_i64(system_ms());
    hasher.write_u64(COUNTER.fetch_add(1, Ordering::Relaxed));
    hasher.write_u32(std::process::id());
    (hasher.finish() >> 16) as u32
}

/// A new id that no loaded swarm and no folder under the state directory uses.
pub fn new_swarm_id(state: &State) -> String {
    loop {
        let id = format!("sw-{:08x}", random_u32());
        if !state.swarms.contains_key(&id) && !state.dir.join(&id).exists() {
            return id;
        }
    }
}
