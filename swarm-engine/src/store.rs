//! Storage under `--dir`: `swarm.json` and `members.json` written whole through a temp file and rename,
//! `board.jsonl` append-only with an fsync after each append.

use crate::model::{Member, Post, State, SwarmMeta, SwarmState};
use crate::stall;
use serde::Serialize;
use std::collections::BTreeMap;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

const SWARM_FILE: &str = "swarm.json";
const MEMBERS_FILE: &str = "members.json";
const BOARD_FILE: &str = "board.jsonl";

pub fn swarm_dir(dir: &Path, id: &str) -> PathBuf {
    dir.join(id)
}

/// Writes `value` as JSON to `path` through `<path>.tmp`, an fsync and a rename.
fn write_whole<T: Serialize + ?Sized>(path: &Path, value: &T) -> io::Result<()> {
    let tmp = path.with_extension("json.tmp");
    let bytes = serde_json::to_vec_pretty(value).map_err(io::Error::other)?;
    {
        let mut file = File::create(&tmp)?;
        file.write_all(&bytes)?;
        file.write_all(b"\n")?;
        file.sync_all()?;
    }
    fs::rename(&tmp, path)?;
    if let Some(parent) = path.parent() {
        // Make the rename itself durable; a failure here is not fatal on every platform.
        if let Ok(dir) = File::open(parent) {
            let _ = dir.sync_all();
        }
    }
    Ok(())
}

pub fn write_meta(dir: &Path, meta: &SwarmMeta) -> io::Result<()> {
    write_whole(&swarm_dir(dir, &meta.id).join(SWARM_FILE), meta)
}

pub fn write_members(dir: &Path, id: &str, members: &[Member]) -> io::Result<()> {
    write_whole(&swarm_dir(dir, id).join(MEMBERS_FILE), members)
}

/// Makes the folder and the three files of a new swarm.
pub fn create_swarm(dir: &Path, meta: &SwarmMeta) -> io::Result<()> {
    let sdir = swarm_dir(dir, &meta.id);
    fs::create_dir(&sdir)?;
    write_members(dir, &meta.id, &[])?;
    File::create(sdir.join(BOARD_FILE))?.sync_all()?;
    // swarm.json last: a folder without it is not loaded.
    write_meta(dir, meta)
}

/// Appends one post as one line and fsyncs it.
pub fn append_post(dir: &Path, id: &str, post: &Post) -> io::Result<()> {
    let mut line = serde_json::to_vec(post).map_err(io::Error::other)?;
    line.push(b'\n');
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(swarm_dir(dir, id).join(BOARD_FILE))?;
    file.write_all(&line)?;
    file.sync_data()
}

/// Loads every swarm under `dir`. Folders that cannot be read are reported on stderr and skipped.
pub fn load_all(dir: &Path) -> io::Result<State> {
    fs::create_dir_all(dir)?;
    let mut swarms = BTreeMap::new();
    for entry in fs::read_dir(dir)? {
        let path = entry?.path();
        if !path.is_dir() {
            continue;
        }
        match load_swarm(&path) {
            Ok(Some(swarm)) => {
                swarms.insert(swarm.meta.id.clone(), swarm);
            }
            Ok(None) => {}
            Err(err) => eprintln!("tw-swarm: skipped {}: {err}", path.display()),
        }
    }
    Ok(State {
        dir: dir.to_path_buf(),
        swarms,
    })
}

fn load_swarm(path: &Path) -> io::Result<Option<SwarmState>> {
    let meta_path = path.join(SWARM_FILE);
    if !meta_path.exists() {
        return Ok(None);
    }
    let meta: SwarmMeta = serde_json::from_slice(&fs::read(&meta_path)?).map_err(io::Error::other)?;
    let members_path = path.join(MEMBERS_FILE);
    let members: Vec<Member> = if members_path.exists() {
        serde_json::from_slice(&fs::read(&members_path)?).map_err(io::Error::other)?
    } else {
        Vec::new()
    };
    let posts = load_board(&path.join(BOARD_FILE), &meta.id)?;
    let (stall, notices_in_row) = stall::rebuild(&posts);
    Ok(Some(SwarmState {
        meta,
        members,
        posts,
        stall,
        notices_in_row,
    }))
}

/// Reads `board.jsonl`. A torn last line (no `\n`) is dropped, reported on stderr, and cut from the file so the
/// next append starts on a fresh line.
fn load_board(path: &Path, id: &str) -> io::Result<Vec<Post>> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let bytes = fs::read(path)?;
    let whole = match bytes.iter().rposition(|b| *b == b'\n') {
        Some(last_nl) => last_nl + 1,
        None => 0,
    };
    if whole < bytes.len() {
        eprintln!(
            "tw-swarm: {id}: dropped a torn last board line ({} bytes without a newline)",
            bytes.len() - whole
        );
        OpenOptions::new().write(true).open(path)?.set_len(whole as u64)?;
    }
    let mut posts: Vec<Post> = Vec::new();
    for (index, line) in bytes[..whole].split(|b| *b == b'\n').enumerate() {
        if line.is_empty() {
            continue;
        }
        match serde_json::from_slice::<Post>(line) {
            Ok(post) if posts.last().is_none_or(|p| p.seq < post.seq) => posts.push(post),
            Ok(post) => eprintln!("tw-swarm: {id}: skipped board line {} (seq {} out of order)", index + 1, post.seq),
            Err(err) => eprintln!("tw-swarm: {id}: skipped board line {} ({err})", index + 1),
        }
    }
    Ok(posts)
}
