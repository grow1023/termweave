//! The ops that answer at once: create, list, get, close, add, remove, state, post, read, tick.
//! Each handler checks, writes to disk, then changes memory, and pushes the events it caused.

use crate::board::{self, is_name_char, DEFAULT_LIMIT};
use crate::model::*;
use crate::protocol::{fields, refuse, Refusal, Reply, Req};
use crate::{ids, stall, store};
use serde_json::{json, Value};

pub struct Ctx<'a> {
    pub state: &'a mut State,
    pub now: i64,
    pub events: Vec<Value>,
}

fn storage(err: std::io::Error) -> Refusal {
    refuse("storage_error", format!("The swarm could not be saved: {err}."))
}

fn chars(s: &str) -> usize {
    s.chars().count()
}

fn has_control(s: &str) -> bool {
    s.chars().any(char::is_control)
}

pub fn swarm_ref<'s>(state: &'s State, req: &Req) -> Result<&'s SwarmState, Refusal> {
    req.str("swarm")
        .and_then(|id| state.swarms.get(id))
        .ok_or_else(|| refuse("unknown_swarm", "No swarm has that id."))
}

fn swarm_id(state: &State, req: &Req) -> Result<String, Refusal> {
    swarm_ref(state, req).map(|s| s.meta.id.clone())
}

fn swarm_event(ctx: &mut Ctx, id: &str) -> Value {
    let value = ctx.state.swarms[id].to_json();
    ctx.events.push(json!({"event": "swarm", "swarm": value}));
    value
}

pub fn create(ctx: &mut Ctx, req: &Req) -> Reply {
    let title = req.need_str("title", "invalid_title")?.trim();
    if title.is_empty() || chars(title) > MAX_TITLE_CHARS || has_control(title) {
        return Err(refuse("invalid_title", format!("The title must be 1 to {MAX_TITLE_CHARS} characters on one line.")));
    }
    let project = req.need_str("project", "invalid_project")?;
    if project.trim().is_empty() || chars(project) > MAX_PROJECT_CHARS || has_control(project) {
        return Err(refuse("invalid_project", "The project must be a path of 1 to 4096 characters on one line."));
    }
    let id = ids::new_swarm_id(ctx.state);
    let meta = SwarmMeta {
        id: id.clone(),
        title: title.to_string(),
        project: project.to_string(),
        created_at: ctx.now,
        closed_at: None,
    };
    store::create_swarm(&ctx.state.dir, &meta).map_err(storage)?;
    let swarm = SwarmState { meta, members: Vec::new(), posts: Vec::new(), stall: None, notices_in_row: 0 };
    ctx.state.swarms.insert(id.clone(), swarm);
    Ok(fields(vec![("swarm", swarm_event(ctx, &id))]))
}

pub fn list(ctx: &mut Ctx) -> Reply {
    let mut swarms: Vec<&SwarmState> = ctx.state.swarms.values().collect();
    swarms.sort_by(|a, b| (b.meta.created_at, &b.meta.id).cmp(&(a.meta.created_at, &a.meta.id)));
    let all: Vec<Value> = swarms.iter().map(|s| s.to_json()).collect();
    Ok(fields(vec![("swarms", Value::Array(all))]))
}

pub fn get(ctx: &mut Ctx, req: &Req) -> Reply {
    Ok(fields(vec![("swarm", swarm_ref(ctx.state, req)?.to_json())]))
}

pub fn close(ctx: &mut Ctx, req: &Req) -> Reply {
    let id = swarm_id(ctx.state, req)?;
    let swarm = ctx.state.swarms.get_mut(&id).expect("checked");
    if swarm.is_closed() {
        return Ok(fields(vec![("swarm", swarm.to_json())]));
    }
    let meta = SwarmMeta { closed_at: Some(ctx.now), ..swarm.meta.clone() };
    store::write_meta(&ctx.state.dir, &meta).map_err(storage)?;
    swarm.meta = meta;
    Ok(fields(vec![("swarm", swarm_event(ctx, &id))]))
}

fn valid_name(name: &str) -> bool {
    let n = chars(name);
    (1..=MAX_NAME_CHARS).contains(&n) && name.chars().all(is_name_char) && name != OWNER && name != ENGINE
}

pub fn add(ctx: &mut Ctx, req: &Req) -> Reply {
    let id = swarm_id(ctx.state, req)?;
    let swarm = &ctx.state.swarms[&id];
    if swarm.is_closed() {
        return Err(refuse("closed", "The swarm is closed."));
    }
    let name = req.need_str("name", "invalid_name")?;
    if !valid_name(name) {
        return Err(refuse("invalid_name", format!(
            "A name is 1 to {MAX_NAME_CHARS} lowercase letters, digits or \"-\", and not \"owner\" or \"engine\"."
        )));
    }
    if swarm.member(name).is_some() {
        return Err(refuse("name_taken", "A member of this swarm already has that name."));
    }
    let role = req.need_str("role", "invalid_role")?;
    if !ROLES.contains(&role) {
        return Err(refuse("invalid_role", "The role must be coordinator, worker or verifier."));
    }
    let live: Vec<&Member> = swarm.members.iter().filter(|m| m.is_live()).collect();
    if role == "coordinator" && live.iter().any(|m| m.role == "coordinator") {
        return Err(refuse("second_coordinator", "The swarm already has a coordinator."));
    }
    if live.len() >= MAX_MEMBERS {
        return Err(refuse("too_many_members", format!("A swarm has at most {MAX_MEMBERS} members that are not stopped.")));
    }
    let brief = req.need_str("brief", "invalid_brief")?;
    if brief.trim().is_empty() || chars(brief) > MAX_BRIEF_CHARS {
        return Err(refuse("invalid_brief", format!("The brief must be 1 to {MAX_BRIEF_CHARS} characters.")));
    }
    let bot_id = req.need_str("bot_id", "bad_request")?;
    let member = Member {
        name: name.to_string(),
        role: role.to_string(),
        bot_id: bot_id.to_string(),
        state: "resting".to_string(),
        brief: brief.to_string(),
        joined_at: ctx.now,
        state_at: ctx.now,
        read_seq: 0,
    };
    let members = [swarm.members.clone(), vec![member]].concat();
    save_members(ctx, &id, members)?;
    Ok(fields(vec![("swarm", swarm_event(ctx, &id))]))
}

fn save_members(ctx: &mut Ctx, id: &str, members: Vec<Member>) -> Result<(), Refusal> {
    store::write_members(&ctx.state.dir, id, &members).map_err(storage)?;
    ctx.state.swarms.get_mut(id).expect("checked").members = members;
    Ok(())
}

/// Sets one member's state. Same state: nothing changes and no event is sent.
fn set_state(ctx: &mut Ctx, id: &str, name: &str, new_state: &str) -> Reply {
    let swarm = &ctx.state.swarms[id];
    if swarm.member(name).is_none() {
        return Err(refuse("unknown_member", "The swarm has no member with that name."));
    }
    if swarm.member(name).is_some_and(|m| m.state == new_state) {
        return Ok(fields(vec![("swarm", swarm.to_json())]));
    }
    let now = ctx.now;
    let members = swarm
        .members
        .iter()
        .map(|m| match m.name == name {
            true => Member { state: new_state.to_string(), state_at: now, ..m.clone() },
            false => m.clone(),
        })
        .collect();
    save_members(ctx, id, members)?;
    Ok(fields(vec![("swarm", swarm_event(ctx, id))]))
}

pub fn remove(ctx: &mut Ctx, req: &Req) -> Reply {
    let id = swarm_id(ctx.state, req)?;
    let name = req.str("name").unwrap_or("");
    set_state(ctx, &id, name, "stopped")
}

pub fn state(ctx: &mut Ctx, req: &Req) -> Reply {
    let id = swarm_id(ctx.state, req)?;
    let name = req.str("name").unwrap_or("");
    if ctx.state.swarms[&id].member(name).is_none() {
        return Err(refuse("unknown_member", "The swarm has no member with that name."));
    }
    let new_state = req.need_str("state", "invalid_state")?;
    if !STATES.contains(&new_state) {
        return Err(refuse("invalid_state", "The state must be working, resting, asking or stopped."));
    }
    // stopped is final: a revived member could make a second coordinator or a seventh live member.
    let stopped = ctx.state.swarms[&id].member(name).is_some_and(|m| !m.is_live());
    if stopped && new_state != "stopped" {
        return Err(refuse("invalid_state", "A stopped member cannot change state; add it again under a new name."));
    }
    set_state(ctx, &id, name, new_state)
}

pub fn post(ctx: &mut Ctx, req: &Req) -> Reply {
    let id = swarm_id(ctx.state, req)?;
    let swarm = &ctx.state.swarms[&id];
    if swarm.is_closed() {
        return Err(refuse("closed", "The swarm is closed."));
    }
    let from = req.str("from").unwrap_or("");
    if from != OWNER && swarm.live_member(from).is_none() {
        return Err(refuse("unknown_member", "Only a member that is not stopped, or the owner, can post."));
    }
    let text = req.need_str("text", "invalid_text")?;
    if text.trim().is_empty() || chars(text) > MAX_POST_CHARS {
        return Err(refuse("invalid_text", format!("The text must be 1 to {MAX_POST_CHARS} characters.")));
    }
    let post = board::append(ctx.state, &id, from, text, ctx.now)?;
    ctx.events.push(json!({"event": "post", "swarm": id, "post": post}));
    Ok(fields(vec![("post", post)]))
}

pub fn read(ctx: &mut Ctx, req: &Req) -> Reply {
    let id = swarm_id(ctx.state, req)?;
    let since = req.uint("since", 0)?;
    let limit = board::clamp_limit(req.uint("limit", DEFAULT_LIMIT)?);
    let reader = match req.fields.get("for") {
        None | Some(Value::Null) => None,
        Some(v) => Some(v.as_str().unwrap_or("").to_string()),
    };
    let swarm = &ctx.state.swarms[&id];
    if reader.as_deref().is_some_and(|n| swarm.member(n).is_none()) {
        return Err(refuse("unknown_member", "The swarm has no member with that name."));
    }
    let posts = board::select(swarm, since, limit, None);
    let last_seq = swarm.last_seq();
    if let Some(name) = reader {
        let upto = posts.last().and_then(|p| p["seq"].as_u64()).unwrap_or(since.min(last_seq));
        let member = swarm.member(&name).expect("checked");
        if upto > member.read_seq {
            let members = swarm
                .members
                .iter()
                .map(|m| match m.name == name {
                    true => Member { read_seq: upto, ..m.clone() },
                    false => m.clone(),
                })
                .collect();
            save_members(ctx, &id, members)?;
        }
    }
    Ok(fields(vec![("posts", Value::Array(posts)), ("last_seq", json!(last_seq))]))
}

pub fn tick(ctx: &mut Ctx) -> Reply {
    let (stalls, mut events) = stall::tick(ctx.state, ctx.now);
    ctx.events.append(&mut events);
    Ok(fields(vec![("stalls", Value::Array(stalls))]))
}
