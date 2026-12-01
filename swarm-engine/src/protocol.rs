//! Line protocol: one JSON object per line on stdin and stdout.

use serde_json::{json, Map, Value};
use std::io::{self, Write};

/// A refused request: `{"id", "ok": false, "code", "message"}`.
#[derive(Debug)]
pub struct Refusal {
    pub code: &'static str,
    pub message: String,
}

pub fn refuse(code: &'static str, message: impl Into<String>) -> Refusal {
    Refusal {
        code,
        message: message.into(),
    }
}

pub type Reply = Result<Map<String, Value>, Refusal>;

/// Writes one line to stdout and flushes it. Callers hold the state lock, so lines never interleave.
pub fn emit(value: &Value) {
    let mut out = io::stdout().lock();
    let line = value.to_string();
    if writeln!(out, "{line}").and_then(|_| out.flush()).is_err() {
        // stdout is gone: the server has gone, so the engine goes too.
        std::process::exit(0);
    }
}

pub fn answer(id: &Value, reply: Reply) -> Value {
    match reply {
        Ok(mut fields) => {
            let mut obj = Map::new();
            obj.insert("id".into(), id.clone());
            obj.insert("ok".into(), Value::Bool(true));
            obj.append(&mut fields);
            Value::Object(obj)
        }
        Err(r) => json!({"id": id, "ok": false, "code": r.code, "message": r.message}),
    }
}

/// A request's fields with typed getters. A wrong type is a `bad_request` unless the caller maps it.
pub struct Req<'a> {
    pub fields: &'a Map<String, Value>,
}

impl<'a> Req<'a> {
    /// A string field; `None` when it is missing or not a string.
    pub fn str(&self, key: &str) -> Option<&'a str> {
        self.fields.get(key).and_then(Value::as_str)
    }

    /// A string field that must be present, else `code`.
    pub fn need_str(&self, key: &str, code: &'static str) -> Result<&'a str, Refusal> {
        self.str(key)
            .ok_or_else(|| refuse(code, format!("The field \"{key}\" must be a string.")))
    }

    /// A non-negative whole number, `default` when missing.
    pub fn uint(&self, key: &str, default: u64) -> Result<u64, Refusal> {
        match self.fields.get(key) {
            None | Some(Value::Null) => Ok(default),
            Some(v) => v.as_u64().ok_or_else(|| {
                refuse("bad_request", format!("The field \"{key}\" must be a whole number of 0 or more."))
            }),
        }
    }

    pub fn bool(&self, key: &str) -> Result<bool, Refusal> {
        match self.fields.get(key) {
            None | Some(Value::Null) => Ok(false),
            Some(Value::Bool(b)) => Ok(*b),
            Some(_) => Err(refuse("bad_request", format!("The field \"{key}\" must be true or false."))),
        }
    }
}

/// Builds an answer map from pairs.
pub fn fields(pairs: Vec<(&str, Value)>) -> Map<String, Value> {
    pairs.into_iter().map(|(k, v)| (k.to_string(), v)).collect()
}
