//! `wait`: at once, on a later post, with `mentions_only`, at the timeout; it never blocks other requests.

mod common;
use common::Engine;
use serde_json::json;
use std::time::{Duration, Instant};

fn seqs(answer: &serde_json::Value) -> Vec<u64> {
    answer["posts"].as_array().unwrap().iter().map(|p| p["seq"].as_u64().unwrap()).collect()
}

fn team() -> (Engine, String) {
    let mut e = Engine::new();
    let id = e.create("Wait");
    e.add(&id, "ann", "worker");
    e.add(&id, "bob", "worker");
    (e, id)
}

#[test]
fn answers_at_once_when_posts_exist() {
    let (mut e, id) = team();
    e.post(&id, "ann", "one");
    e.post(&id, "ann", "two");
    let start = Instant::now();
    let a = e.ok("wait", json!({"swarm": id, "name": "bob", "since": 1, "timeout_ms": 600000}));
    assert!(start.elapsed() < Duration::from_secs(2));
    assert_eq!(seqs(&a), vec![2]);
    assert_eq!(a["timed_out"], false);
}

#[test]
fn answers_on_a_later_post_without_blocking_others() {
    let (mut e, id) = team();
    let w = e.send("wait", json!({"swarm": id, "name": "bob", "since": 0, "timeout_ms": 600000}));
    assert!(e.answer_within(w, Duration::from_millis(300)).is_none(), "nothing to answer yet");
    // other requests are answered while the wait is parked
    e.ok("list", json!({}));
    e.ok("get", json!({"swarm": id}));
    let w2 = e.send("wait", json!({"swarm": id, "name": "ann", "since": 0, "timeout_ms": 600000}));
    e.post(&id, "ann", "here it is");
    let a = e.answer(w);
    assert_eq!(a["ok"], true);
    assert_eq!(seqs(&a), vec![1]);
    assert_eq!(a["timed_out"], false);
    assert_eq!(seqs(&e.answer(w2)), vec![1]);
}

#[test]
fn mentions_only_waits_for_a_mention() {
    let (mut e, id) = team();
    e.post(&id, "ann", "no mention here");
    let w = e.send(
        "wait",
        json!({"swarm": id, "name": "bob", "since": 0, "mentions_only": true, "timeout_ms": 600000}),
    );
    assert!(e.answer_within(w, Duration::from_millis(300)).is_none(), "an existing post without @bob is no match");
    e.post(&id, "ann", "still nothing for bobby");
    e.post(&id, "owner", "@ann only");
    assert!(e.answer_within(w, Duration::from_millis(300)).is_none());
    e.post(&id, "ann", "@bob your turn");
    let a = e.answer(w);
    assert_eq!(seqs(&a), vec![4]);
    assert_eq!(a["posts"][0]["mentions"], json!(["bob"]));
    // at once, filtered: of four posts only the one that mentions bob
    let a = e.ok("wait", json!({"swarm": id, "name": "bob", "since": 0, "mentions_only": true, "timeout_ms": 1000}));
    assert_eq!(seqs(&a), vec![4]);
}

#[test]
fn times_out_with_no_posts() {
    let (mut e, id) = team();
    e.post(&id, "ann", "old");
    let start = Instant::now();
    let a = e.ok("wait", json!({"swarm": id, "name": "bob", "since": 1, "timeout_ms": 300}));
    let took = start.elapsed();
    assert!(took >= Duration::from_millis(280), "answered after {took:?}");
    assert_eq!(a["posts"], json!([]));
    assert_eq!(a["timed_out"], true);
    // timeout 0 answers at once
    let a = e.ok("wait", json!({"swarm": id, "name": "bob", "since": 1, "timeout_ms": 0}));
    assert_eq!(a["timed_out"], true);
}

#[test]
fn waiting_does_not_change_state() {
    let (mut e, id) = team();
    e.set_state(&id, "bob", "working");
    e.ok("wait", json!({"swarm": id, "name": "bob", "since": 0, "timeout_ms": 50}));
    assert_eq!(e.get(&id)["members"][1]["state"], "working");
}
