//! Every op's success path, every refusal code of the contract table, seq without gaps, mentions.

mod common;
use common::{Engine, T0};
use serde_json::{json, Value};

fn names(members: &Value) -> Vec<String> {
    members.as_array().unwrap().iter().map(|m| m["name"].as_str().unwrap().to_string()).collect()
}

#[test]
fn create_get_list_close() {
    let mut e = Engine::new();
    let a = e.ok("create", json!({"title": "  Ship it  ", "project": "/work/a"}));
    let s = &a["swarm"];
    let id = s["id"].as_str().unwrap().to_string();
    assert!(id.len() == 11 && id.starts_with("sw-"), "{id}");
    assert!(id[3..].chars().all(|c| c.is_ascii_digit() || ('a'..='f').contains(&c)), "{id}");
    assert_eq!(s["title"], "Ship it");
    assert_eq!(s["project"], "/work/a");
    assert_eq!(s["created_at"], T0);
    assert_eq!(s["closed_at"], Value::Null);
    assert_eq!(s["members"], json!([]));
    assert_eq!(s["last_seq"], 0);
    assert_eq!(s["stall"], Value::Null);
    let events = e.take_events();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0]["event"], "swarm");
    assert_eq!(events[0]["swarm"]["id"], json!(id));

    e.advance(1000);
    let second = e.create("Second");
    let list = e.ok("list", json!({}))["swarms"].clone();
    let order: Vec<&str> = list.as_array().unwrap().iter().map(|s| s["id"].as_str().unwrap()).collect();
    assert_eq!(order, vec![second.as_str(), id.as_str()], "newest first");

    assert_eq!(e.get(&id)["title"], "Ship it");
    e.advance(500);
    let closed = e.ok("close", json!({"swarm": id}))["swarm"].clone();
    assert_eq!(closed["closed_at"], T0 + 1500);
    e.take_events();
    // Closing again keeps the first time.
    e.advance(500);
    assert_eq!(e.ok("close", json!({"swarm": id}))["swarm"]["closed_at"], T0 + 1500);
}

#[test]
fn add_remove_state() {
    let mut e = Engine::new();
    let id = e.create("Team");
    let s = e.add(&id, "lead", "coordinator")["swarm"].clone();
    let m = &s["members"][0];
    assert_eq!(m["name"], "lead");
    assert_eq!(m["role"], "coordinator");
    assert_eq!(m["bot_id"], "bot-lead");
    assert_eq!(m["state"], "resting");
    assert_eq!(m["brief"], "lead does its part");
    assert_eq!(m["joined_at"], T0);
    assert_eq!(m["state_at"], T0);
    assert_eq!(m["read_seq"], 0);
    e.add(&id, "w-1", "worker");
    e.add(&id, "check", "verifier");
    e.take_events();

    e.advance(10);
    let s = e.set_state(&id, "w-1", "working")["swarm"].clone();
    assert_eq!(s["members"][1]["state"], "working");
    assert_eq!(s["members"][1]["state_at"], T0 + 10);
    let events = e.take_events();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0]["event"], "swarm");

    e.advance(10);
    let s = e.ok("remove", json!({"swarm": id, "name": "w-1"}))["swarm"].clone();
    assert_eq!(names(&s["members"]), vec!["lead", "w-1", "check"], "a removed member stays in the roster");
    assert_eq!(s["members"][1]["state"], "stopped");
    assert_eq!(s["members"][1]["state_at"], T0 + 20);
    for state in ["asking", "resting", "working", "stopped"] {
        assert_eq!(e.set_state(&id, "lead", state)["swarm"]["members"][0]["state"], state);
    }
}

#[test]
fn stopped_is_final_so_limits_hold() {
    let mut e = Engine::new();
    let id = e.create("Final");
    e.add(&id, "lead", "coordinator");
    e.ok("remove", json!({"swarm": id, "name": "lead"}));
    e.add(&id, "lead2", "coordinator");
    // reviving the old coordinator would make two
    e.refused("state", json!({"swarm": id, "name": "lead", "state": "working"}), "invalid_state");
    for n in ["a", "b", "c", "d", "e"] {
        e.add(&id, n, "worker");
    }
    e.ok("remove", json!({"swarm": id, "name": "a"}));
    e.add(&id, "f", "worker");
    // reviving "a" would make seven live members
    e.refused("state", json!({"swarm": id, "name": "a", "state": "resting"}), "invalid_state");
    // stopped again is harmless
    e.ok("state", json!({"swarm": id, "name": "a", "state": "stopped"}));
    let live = e.get(&id)["members"].as_array().unwrap().iter().filter(|m| m["state"] != "stopped").count();
    assert_eq!(live, 6);
}

#[test]
fn every_refusal_code() {
    let mut e = Engine::new();
    // create
    e.refused("create", json!({"title": "", "project": "/p"}), "invalid_title");
    e.refused("create", json!({"title": "   ", "project": "/p"}), "invalid_title");
    e.refused("create", json!({"title": "x".repeat(81), "project": "/p"}), "invalid_title");
    e.refused("create", json!({"project": "/p"}), "invalid_title");
    e.refused("create", json!({"title": "t", "project": ""}), "invalid_project");
    e.refused("create", json!({"title": "t"}), "invalid_project");
    e.ok("create", json!({"title": "가".repeat(80), "project": "/p"}));
    // unknown_swarm on every op that names a swarm
    for op in ["get", "close", "add", "remove", "state", "post", "read", "wait"] {
        e.refused(op, json!({"swarm": "sw-00000000", "name": "a", "from": "a", "text": "x"}), "unknown_swarm");
    }
    let id = e.create("Team");
    let add = |name: &str, role: &str, brief: &str| {
        json!({"swarm": id, "name": name, "role": role, "bot_id": "b", "brief": brief})
    };
    for bad in ["", "Bob", "a b", "a_b", "owner", "engine", &"a".repeat(25), "é"] {
        e.refused("add", add(bad, "worker", "brief"), "invalid_name");
    }
    e.ok("add", add(&"a".repeat(24), "worker", "brief"));
    e.refused("add", add(&"a".repeat(24), "worker", "brief"), "name_taken");
    e.refused("add", add("x", "boss", "brief"), "invalid_role");
    e.refused("add", add("x", "worker", ""), "invalid_brief");
    e.refused("add", add("x", "worker", &"b".repeat(4001)), "invalid_brief");
    e.ok("add", add("lead", "coordinator", "brief"));
    e.refused("add", add("lead2", "coordinator", "brief"), "second_coordinator");
    for n in ["m3", "m4", "m5", "m6"] {
        e.ok("add", add(n, "worker", &"b".repeat(4000)));
    }
    e.refused("add", add("m7", "worker", "brief"), "too_many_members");
    // a stopped member frees its place; its name stays taken
    e.ok("remove", json!({"swarm": id, "name": "m6"}));
    e.refused("add", add("m6", "worker", "brief"), "name_taken");
    e.ok("add", add("m7", "worker", "brief"));
    // remove / state
    e.refused("remove", json!({"swarm": id, "name": "ghost"}), "unknown_member");
    e.refused("state", json!({"swarm": id, "name": "ghost", "state": "working"}), "unknown_member");
    e.refused("state", json!({"swarm": id, "name": "lead", "state": "sleeping"}), "invalid_state");
    // post
    e.refused("post", json!({"swarm": id, "from": "ghost", "text": "hi"}), "unknown_member");
    e.refused("post", json!({"swarm": id, "from": "m6", "text": "hi"}), "unknown_member");
    e.refused("post", json!({"swarm": id, "from": "engine", "text": "hi"}), "unknown_member");
    e.refused("post", json!({"swarm": id, "from": "lead", "text": " \n "}), "invalid_text");
    e.refused("post", json!({"swarm": id, "from": "lead", "text": "x".repeat(8001)}), "invalid_text");
    e.ok("post", json!({"swarm": id, "from": "lead", "text": "x".repeat(8000)}));
    // read / wait
    e.refused("read", json!({"swarm": id, "for": "ghost"}), "unknown_member");
    e.refused("wait", json!({"swarm": id, "name": "ghost", "timeout_ms": 0}), "unknown_member");
    // closed
    e.ok("close", json!({"swarm": id}));
    e.refused("add", add("late", "worker", "brief"), "closed");
    e.refused("post", json!({"swarm": id, "from": "owner", "text": "hi"}), "closed");
}

#[test]
fn malformed_requests() {
    let mut e = Engine::new();
    e.send_raw("this is not json");
    let a = e.next_line();
    assert_eq!(a["code"], "bad_request");
    e.send_raw("[1,2]");
    assert_eq!(e.next_line()["code"], "bad_request");
    e.refused("fly", json!({}), "unknown_op");
    let id = e.create("t");
    e.refused("read", json!({"swarm": id, "since": -1}), "bad_request");
    // still answering after the bad lines
    e.ok("list", json!({}));
}

#[test]
fn post_read_and_seq_without_gaps() {
    let mut e = Engine::new();
    let id = e.create("Board");
    e.add(&id, "ann", "worker");
    e.add(&id, "bob", "worker");
    e.take_events();
    for i in 0..30 {
        let from = ["ann", "bob", "owner"][i % 3];
        // refused posts in between must not consume a seq
        e.refused("post", json!({"swarm": id, "from": from, "text": ""}), "invalid_text");
        e.advance(1);
        let p = e.post(&id, from, &format!("message {i}"));
        assert_eq!(p["seq"], i as u64 + 1);
        assert_eq!(p["from"], from);
        assert_eq!(p["at"], e.now());
    }
    let events = e.take_events();
    assert_eq!(events.len(), 30);
    assert!(events.iter().all(|ev| ev["event"] == "post" && ev["swarm"] == json!(id)));
    let seqs: Vec<u64> = events.iter().map(|ev| ev["post"]["seq"].as_u64().unwrap()).collect();
    assert_eq!(seqs, (1..=30).collect::<Vec<_>>());
    assert_eq!(e.get(&id)["last_seq"], 30);

    let r = e.ok("read", json!({"swarm": id}));
    assert_eq!(r["posts"].as_array().unwrap().len(), 30);
    assert_eq!(r["last_seq"], 30);
    let r = e.ok("read", json!({"swarm": id, "since": 25, "limit": 3}));
    let got: Vec<u64> = r["posts"].as_array().unwrap().iter().map(|p| p["seq"].as_u64().unwrap()).collect();
    assert_eq!(got, vec![26, 27, 28]);
    assert_eq!(e.ok("read", json!({"swarm": id, "since": 30}))["posts"], json!([]));
    // read with "for" sets read_seq, never lowers it
    e.ok("read", json!({"swarm": id, "since": 10, "limit": 5, "for": "bob"}));
    assert_eq!(e.get(&id)["members"][1]["read_seq"], 15);
    e.ok("read", json!({"swarm": id, "since": 0, "limit": 2, "for": "bob"}));
    assert_eq!(e.get(&id)["members"][1]["read_seq"], 15);
    e.ok("read", json!({"swarm": id, "since": 99, "for": "bob"}));
    assert_eq!(e.get(&id)["members"][1]["read_seq"], 30);
}

#[test]
fn read_limit_defaults_and_max() {
    let mut e = Engine::new();
    let id = e.create("Many");
    for i in 0..510 {
        e.post(&id, "owner", &format!("n{i}"));
    }
    assert_eq!(e.ok("read", json!({"swarm": id}))["posts"].as_array().unwrap().len(), 200);
    assert_eq!(e.ok("read", json!({"swarm": id, "limit": 9999}))["posts"].as_array().unwrap().len(), 500);
}

#[test]
fn mentions() {
    let mut e = Engine::new();
    let id = e.create("Talk");
    for n in ["ann", "bob", "bo", "a-1"] {
        e.add(&id, n, "worker");
    }
    e.add(&id, "gone", "worker");
    e.ok("remove", json!({"swarm": id, "name": "gone"}));
    let cases: Vec<(&str, Vec<&str>)> = vec![
        ("@ann please", vec!["ann"]),
        ("hi @bob, and @ann.", vec!["bob", "ann"]),
        ("@bob @bob @ann @bob", vec!["bob", "ann"]),
        ("@owner look", vec![]),
        ("@bobby is not bob", vec![]),
        ("mail me at x@bob or ann@ann", vec![]),
        ("@bo and @bob", vec!["bo", "bob"]),
        ("@a-1: done", vec!["a-1"]),
        ("@a-1- no", vec![]),
        ("(@ann)", vec!["ann"]),
        ("@Ann upper case", vec![]),
        ("@@ann", vec!["ann"]),
        ("@gone stopped", vec![]),
        ("@nobody", vec![]),
        ("한글@ann 붙음", vec!["ann"]),
        ("@ann", vec!["ann"]),
    ];
    for (text, want) in cases {
        let p = e.post(&id, "owner", text);
        assert_eq!(p["mentions"], json!(want), "text: {text}");
    }
}
