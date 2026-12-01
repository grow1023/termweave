//! Restart keeps swarms, roster and board; a torn last board line is dropped; exit 0 when stdin closes.

mod common;
use common::Engine;
use serde_json::json;
use std::fs::OpenOptions;
use std::io::Write;
use std::time::Duration;

#[test]
fn restart_keeps_swarms_roster_and_board() {
    let mut e = Engine::new();
    let a = e.create("Keep");
    e.advance(1000);
    let b = e.create("Also");
    e.add(&a, "lead", "coordinator");
    e.add(&a, "w", "worker");
    e.set_state(&a, "w", "working");
    e.ok("remove", json!({"swarm": a, "name": "lead"}));
    e.post(&a, "w", "first @w");
    e.post(&a, "owner", "second");
    e.ok("read", json!({"swarm": a, "for": "w"}));
    e.ok("close", json!({"swarm": b}));
    let before_a = e.get(&a);
    let before_b = e.get(&b);
    let before_list = e.ok("list", json!({}))["swarms"].clone();
    let before_board = e.read_all(&a);

    e.restart();
    assert_eq!(e.get(&a), before_a);
    assert_eq!(e.get(&b), before_b);
    assert_eq!(e.ok("list", json!({}))["swarms"], before_list);
    assert_eq!(e.read_all(&a), before_board);
    assert_eq!(before_a["members"][1]["read_seq"], 2);
    // seq continues after a restart
    assert_eq!(e.post(&a, "w", "third")["seq"], 3);
    // the files are where the contract says
    let sdir = e.dir.join(&a);
    for f in ["swarm.json", "members.json", "board.jsonl"] {
        assert!(sdir.join(f).is_file(), "{f}");
    }
    let meta: serde_json::Value = serde_json::from_slice(&std::fs::read(sdir.join("swarm.json")).unwrap()).unwrap();
    let mut keys: Vec<&String> = meta.as_object().unwrap().keys().collect();
    keys.sort();
    assert_eq!(keys, vec!["closed_at", "created_at", "id", "project", "title"]);
}

#[test]
fn torn_last_board_line_is_dropped() {
    let mut e = Engine::new();
    let id = e.create("Torn");
    e.post(&id, "owner", "one");
    e.post(&id, "owner", "two");
    e.close();
    let board = e.dir.join(&id).join("board.jsonl");
    let mut f = OpenOptions::new().append(true).open(&board).unwrap();
    f.write_all(br#"{"seq":3,"from":"owner","text":"thr"#).unwrap();
    drop(f);

    e.restart_after_close();
    assert!(e.stderr_has("torn"), "stderr: {}", e.stderr());
    let posts = e.read_all(&id);
    assert_eq!(posts.len(), 2);
    assert_eq!(e.get(&id)["last_seq"], 2);
    assert_eq!(e.post(&id, "owner", "three")["seq"], 3);

    e.restart();
    let seqs: Vec<u64> = e.read_all(&id).iter().map(|p| p["seq"].as_u64().unwrap()).collect();
    assert_eq!(seqs, vec![1, 2, 3]);
    assert_eq!(e.read_all(&id)[2]["text"], "three");
    let text = std::fs::read_to_string(&board).unwrap();
    assert!(text.lines().all(|l| serde_json::from_str::<serde_json::Value>(l).is_ok()), "{text}");
}

#[test]
fn exits_zero_when_stdin_closes_even_with_a_parked_wait() {
    let mut e = Engine::new();
    let id = e.create("Bye");
    e.add(&id, "w", "worker");
    let w = e.send("wait", json!({"swarm": id, "name": "w", "since": 0, "timeout_ms": 600000}));
    assert!(e.answer_within(w, Duration::from_millis(200)).is_none());
    let status = e.close();
    assert_eq!(status.code(), Some(0));
}

#[test]
fn exits_zero_on_an_empty_stdin() {
    let mut e = Engine::new();
    assert_eq!(e.close().code(), Some(0));
}
