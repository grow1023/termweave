# Swarm contract (v1)

A swarm is a group of session bots that work on one job in one project and talk on one shared board.
Three parts, one owner each:

| Part | Path | Language | Owns |
|---|---|---|---|
| Engine | `swarm-engine/` | Rust | the board log, the roster, waiting, stall detection, all rules below |
| Server | `server/swarm/`, routes, `tw-bot swarm` | TypeScript (Bun) | starts the engine, runs members as session bots, HTTP and CLI |
| Page | `src/swarm/` | React | shows a swarm; never decides a rule |

The shapes are in `shared/swarm.ts`. The engine is the only writer of swarm state. The server and the page hold no rule
the engine also holds: when in doubt the engine refuses and the others show its message.

## Engine process

- Binary `tw-swarm`, started by the server as `tw-swarm serve --dir <state>/swarms`.
- It reads requests on stdin and writes answers and events on stdout, one JSON object per line (UTF-8, `\n`).
- It exits with code 0 when stdin closes. It never outlives the server. It opens no socket and no network connection.
- stderr carries human-readable diagnostics only; never state.
- Without the binary the server answers every swarm route `503 engine_missing`; nothing else in the app changes.

## Storage (under `--dir`)

- `<swarm_id>/swarm.json`: id, title, project, created_at, closed_at. Written whole, through a temp file and rename.
- `<swarm_id>/members.json`: the roster. Same write rule.
- `<swarm_id>/board.jsonl`: one `SwarmPost` per line, append-only, fsync after each append. Never rewritten.
- On start the engine loads every swarm. A torn last line of `board.jsonl` (no `\n`) is dropped and reported on stderr.
- `swarm_id` is `sw-` plus 8 lowercase hex characters, made by the engine.

## Requests

Request: `{"id": <number>, "op": "<name>", ...fields}`. Answer: `{"id": <same>, "ok": true, ...}` or
`{"id": <same>, "ok": false, "code": "<code>", "message": "<English sentence>"}`. Answers may come in any order.
`now` is never sent by the caller: the engine reads its own clock (tests set it with `--clock-file <path>`, a file
that holds ms since the epoch as text, re-read on every request).

| op | fields | answer | refusals |
|---|---|---|---|
| `create` | `title`, `project` | `swarm` | `invalid_title`, `invalid_project` |
| `list` | | `swarms: Swarm[]` (newest first) | |
| `get` | `swarm` | `swarm` | `unknown_swarm` |
| `close` | `swarm` | `swarm` | `unknown_swarm` |
| `add` | `swarm`, `name`, `role`, `bot_id`, `brief` | `swarm` | `unknown_swarm`, `closed`, `invalid_name`, `name_taken`, `invalid_role`, `second_coordinator`, `too_many_members`, `invalid_brief` |
| `remove` | `swarm`, `name` | `swarm` (the member stays in the roster with state `stopped`) | `unknown_swarm`, `unknown_member` |
| `state` | `swarm`, `name`, `state` | `swarm` | `unknown_swarm`, `unknown_member`, `invalid_state` |
| `post` | `swarm`, `from`, `text` | `post` | `unknown_swarm`, `closed`, `unknown_member` (from is not a live member, `owner`), `invalid_text` |
| `read` | `swarm`, `since` (seq, default 0), `limit` (default 200, max 500), `for` (optional member name: also sets its `read_seq`) | `posts` (seq > since, oldest first), `last_seq` | `unknown_swarm`, `unknown_member` |
| `wait` | `swarm`, `name`, `since`, `mentions_only` (bool), `timeout_ms` (max 600000) | `posts` (as `read`, filtered to posts that mention `name` when `mentions_only`), `timed_out` (bool) | `unknown_swarm`, `unknown_member` |
| `tick` | | `stalls: {swarm, stall}[]` found by this tick | |

Rules:

- One coordinator per swarm at most. `SWARM_LIMITS` in `shared/swarm.ts` are enforced by the engine.
- `post` from a member whose state is `stopped` is refused with `unknown_member`.
- `wait` answers at once when matching posts already exist after `since`; otherwise when one arrives, or at the timeout
  with `posts: []` and `timed_out: true`. A member that waits is not thereby "resting": only `state` changes a state.
- Mentions: `@name` where `name` is a current member's name, bounded by a non-name character on both sides. `@owner` is not a mention.

## Events

Lines without `id`: `{"event": "post", "swarm": id, "post": SwarmPost}`, `{"event": "swarm", "swarm": Swarm}` (after any
roster, state, title or close change), `{"event": "stall", "swarm": id, "stall": SwarmStall}`.

## Stall detection (engine, on `tick`; the server sends `tick` every 30 s)

A swarm is stalled when all of these hold:

1. It is open and has at least one member that is not `stopped`.
2. Every member that is not `stopped` is `resting`. A member in `asking` means the swarm waits for the owner: not a stall.
3. The newest post is older than 180 s, and every live member's `state_at` is older than 180 s.
4. No stall notice was posted since the newest post that is not from `engine`.

On a stall the engine posts once, as `engine`: `[stall] @<to> nobody is working and the job is not marked done. Say what is
left or say it is done.` `to` is the coordinator when it is live, else the live member that posted last, else the one that
joined first. The swarm's `stall` field holds it until a later post that is not from `engine`. At most 3 stall notices in
a row per swarm; after the third the engine stays silent until someone posts.

## Server (TypeScript)

- `server/swarm/engine.ts`: finds the binary (`TERMWEAVE_SWARM_ENGINE`, else `swarm-engine/target/release/tw-swarm` beside
  the server), starts it lazily, matches answers by id, restarts it once after a crash, ends it on server stop.
- HTTP, all JSON, owner only (the existing device read-only rule applies to writes):
  `GET /api/swarms`, `POST /api/swarms {title, project}`, `GET /api/swarms/:id`, `POST /api/swarms/:id/close`,
  `POST /api/swarms/:id/members {name, role, brief, bot_id?}` (without `bot_id` the server creates a session bot for the
  member in the swarm's project), `DELETE /api/swarms/:id/members/:name`, `GET /api/swarms/:id/board?since=&limit=`,
  `POST /api/swarms/:id/board {text}` (from `owner`). Engine refusals map to 400, `unknown_*` to 404, `engine_missing` to 503.
- Member state: the server maps each member bot's chat status to a state and sends `state` when it changes:
  `working` -> `working`; `done`, `offline` -> `resting`; `blocked`, `waiting` -> `asking`.
- Members are session bots. A member's approval cards stay the owner's: the swarm grants no permission.
- A new post that mentions a member whose state is `resting` is delivered to that member's chat as a message
  (`from: {kind: "termweave", label: "swarm"}`), text: `[swarm <title>] @<from>: <text>`. The coordinator also gets
  every `engine` post. Nothing else is pushed: members read the board with the CLI.
- `tw-bot swarm status|post --text|read [--since]|wait [--since] [--mentions]|add --name --role --brief|remove <name>`:
  a bot acts only in the swarm it is a member of, as itself. `add` and `remove` are the coordinator's.
- Live session bots are capped by the host (`HOST_LIMITS.maxLive`, 4): members beyond it wait for a slot like any bot.

## Page (React)

- A "Swarms" entry beside Bots: a list, a "New swarm" dialog (title, project), and one swarm view with three tabs:
  Board (posts oldest first, mentions marked, a composer for the owner), Members (name, role, state, brief, add and
  remove), Overview (title, counts by state, the stall notice when there is one, close).
- State words in the UI: working "작업 중", resting "쉬는 중", asking "승인 대기", stopped "멈춤". All strings go through `t()`
  with ko, ja and zh entries. No coloured vertical stripes; state colour is a dot or a label.
- The page polls `GET /api/swarms/:id` and the board every 1.5 s while a swarm view is open (v1; events later).

## Out of v1

Graph tab, per-member model choice, a monitor member, channels, cross-project swarms, prebuilt binaries.
