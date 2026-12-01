//! Stall detection on `tick`: rules 1-4, the choice of `to`, asking is not a stall, at most 3 notices in a row.

mod common;
use common::Engine;
use serde_json::{json, Value};

const QUIET: i64 = 180_000;

fn notice(to: &str) -> String {
    format!("[stall] @{to} nobody is working and the job is not marked done. Say what is left or say it is done.")
}

fn tick(e: &mut Engine) -> Vec<Value> {
    e.ok("tick", json!({}))["stalls"].as_array().unwrap().clone()
}

/// The `to` of the single stall this tick finds.
fn tick_to(e: &mut Engine) -> Option<String> {
    let stalls = tick(e);
    assert!(stalls.len() <= 1, "{stalls:?}");
    stalls.first().map(|s| s["stall"]["to"].as_str().unwrap().to_string())
}

fn team(roles: &[(&str, &str)]) -> (Engine, String) {
    let mut e = Engine::new();
    let id = e.create("Stall");
    for (name, role) in roles {
        e.add(&id, name, role);
    }
    (e, id)
}

#[test]
fn a_quiet_resting_swarm_stalls_once_and_says_so() {
    let (mut e, id) = team(&[("lead", "coordinator"), ("w", "worker")]);
    e.advance(QUIET);
    assert!(tick(&mut e).is_empty(), "exactly 180 s is not older than 180 s");
    e.advance(1);
    e.take_events();
    let stalls = tick(&mut e);
    assert_eq!(stalls.len(), 1);
    let stall = &stalls[0];
    assert_eq!(stall["swarm"], json!(id));
    assert_eq!(stall["stall"], json!({"seq": 1, "to": "lead", "at": e.now()}));
    let events = e.take_events();
    assert_eq!(events.len(), 2, "{events:?}");
    assert_eq!(events[0]["event"], "post");
    assert_eq!(events[0]["post"]["from"], "engine");
    assert_eq!(events[0]["post"]["text"], notice("lead"));
    assert_eq!(events[0]["post"]["mentions"], json!(["lead"]));
    assert_eq!(events[1], json!({"event": "stall", "swarm": id, "stall": stall["stall"]}));
    assert_eq!(e.get(&id)["stall"], stall["stall"]);
    // the notice is the newest post now: the next tick finds nothing
    assert!(tick(&mut e).is_empty());
    // a post that is not from the engine clears the stall field
    e.post(&id, "owner", "keep going");
    assert_eq!(e.get(&id)["stall"], Value::Null);
}

#[test]
fn rule_1_open_with_a_live_member() {
    // no members
    let (mut e, _id) = team(&[]);
    e.advance(QUIET * 2);
    assert!(tick(&mut e).is_empty());
    // every member stopped
    let (mut e, id) = team(&[("w", "worker")]);
    e.ok("remove", json!({"swarm": id, "name": "w"}));
    e.advance(QUIET * 2);
    assert!(tick(&mut e).is_empty());
    // closed
    let (mut e, id) = team(&[("w", "worker")]);
    e.ok("close", json!({"swarm": id}));
    e.advance(QUIET * 2);
    assert!(tick(&mut e).is_empty());
}

#[test]
fn rule_2_every_live_member_resting_and_asking_is_not_a_stall() {
    for (state, stalls) in [("working", false), ("asking", false), ("stopped", true), ("resting", true)] {
        let (mut e, id) = team(&[("a", "worker"), ("b", "worker")]);
        e.set_state(&id, "b", state);
        e.set_state(&id, "b", state);
        e.advance(QUIET + 1);
        assert_eq!(!tick(&mut e).is_empty(), stalls, "b is {state}");
    }
}

#[test]
fn rule_3_newest_post_and_state_changes_are_old() {
    let (mut e, id) = team(&[("a", "worker"), ("b", "worker")]);
    e.advance(QUIET - 10);
    e.post(&id, "owner", "a recent post");
    e.advance(20);
    assert!(tick(&mut e).is_empty(), "the newest post is 10 s old");
    e.advance(QUIET);
    assert_eq!(tick_to(&mut e).as_deref(), Some("a"));

    let (mut e, id) = team(&[("a", "worker"), ("b", "worker")]);
    e.advance(QUIET);
    e.set_state(&id, "b", "working");
    e.advance(5);
    e.set_state(&id, "b", "resting");
    e.advance(QUIET - 4);
    assert!(tick(&mut e).is_empty(), "b's state changed less than 180 s ago");
    e.advance(5);
    assert_eq!(tick(&mut e).len(), 1);
}

#[test]
fn rule_4_and_at_most_three_notices_in_a_row() {
    let (mut e, id) = team(&[("lead", "coordinator")]);
    for n in 1..=3 {
        e.advance(QUIET + 1);
        assert_eq!(tick_to(&mut e).as_deref(), Some("lead"), "notice {n}");
        assert!(tick(&mut e).is_empty(), "no second notice in the same quiet period");
    }
    for _ in 0..3 {
        e.advance(QUIET * 10);
        assert!(tick(&mut e).is_empty(), "silent after the third notice");
    }
    let engine_posts = e.read_all(&id).iter().filter(|p| p["from"] == "engine").count();
    assert_eq!(engine_posts, 3);
    // the limit survives a restart: it is rebuilt from the board
    e.restart();
    assert_eq!(e.get(&id)["stall"]["seq"], 3);
    e.advance(QUIET * 10);
    assert!(tick(&mut e).is_empty());
    // someone posts: the count starts again and the stall clears
    e.post(&id, "lead", "still on it");
    assert_eq!(e.get(&id)["stall"], Value::Null);
    e.advance(QUIET + 1);
    assert_eq!(tick_to(&mut e).as_deref(), Some("lead"));
}

#[test]
fn to_is_coordinator_then_last_poster_then_first_joined() {
    // a live coordinator wins even when others posted later
    let (mut e, id) = team(&[("w1", "worker"), ("lead", "coordinator"), ("w2", "worker")]);
    e.post(&id, "w2", "done my bit");
    e.advance(QUIET + 1);
    assert_eq!(tick_to(&mut e).as_deref(), Some("lead"));

    // a stopped coordinator: the live member that posted last (stopped posters and the owner are skipped)
    let (mut e, id) = team(&[("w1", "worker"), ("lead", "coordinator"), ("w2", "worker"), ("w3", "worker")]);
    e.post(&id, "w2", "one");
    e.post(&id, "w1", "two");
    e.post(&id, "w3", "three");
    e.post(&id, "owner", "four");
    e.ok("remove", json!({"swarm": id, "name": "lead"}));
    e.ok("remove", json!({"swarm": id, "name": "w3"}));
    e.advance(QUIET + 1);
    assert_eq!(tick_to(&mut e).as_deref(), Some("w1"));

    // nobody live posted: the live member that joined first
    let (mut e, id) = team(&[]);
    e.add(&id, "gone", "worker");
    e.advance(1);
    e.add(&id, "first", "worker");
    e.advance(1);
    e.add(&id, "second", "worker");
    e.post(&id, "owner", "hello");
    e.ok("remove", json!({"swarm": id, "name": "gone"}));
    e.advance(QUIET + 1);
    assert_eq!(tick_to(&mut e).as_deref(), Some("first"));
}

#[test]
fn one_tick_covers_every_swarm() {
    let mut e = Engine::new();
    let a = e.create("A");
    let b = e.create("B");
    let c = e.create("C");
    e.add(&a, "x", "worker");
    e.add(&b, "y", "worker");
    e.add(&c, "z", "worker");
    e.set_state(&c, "z", "working");
    e.advance(QUIET + 1);
    let mut found: Vec<String> = tick(&mut e).iter().map(|s| s["swarm"].as_str().unwrap().to_string()).collect();
    found.sort();
    let mut want = vec![a, b];
    want.sort();
    assert_eq!(found, want);
}
