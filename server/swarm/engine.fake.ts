#!/usr/bin/env bun
/**
 * A stand-in for the Rust swarm engine, for the server's tests only: the same line protocol
 * (docs/swarm/CONTRACT.md) with the state in memory. It keeps only the rules the tests need.
 * Extra ops for the tests: `echo` (answers `value` after `delay_ms`) and `crash` (exits with code 1).
 * Started as `bun engine.fake.ts serve --dir <dir>`; it exits when stdin closes, as the engine does.
 */
interface Member { name: string; role: string; bot_id: string; state: string; brief: string; joined_at: number; state_at: number; read_seq: number }
interface Post { seq: number; from: string; text: string; mentions: string[]; at: number }
interface Swarm { id: string; title: string; project: string; created_at: number; closed_at: number | null; members: Member[]; last_seq: number; stall: null }

const swarms = new Map<string, Swarm>();
const boards = new Map<string, Post[]>();
const waits: Array<{ swarm: string; name: string; since: number; mentions: boolean; done: (posts: Post[]) => void }> = [];
let made = 0;
let clock = 1_000;

const out = (value: unknown): void => { process.stdout.write(`${JSON.stringify(value)}\n`); };
const NAME = /^[a-z0-9-]{1,24}$/;

function mentions(text: string, swarm: Swarm): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/(?<![a-z0-9-])@([a-z0-9-]{1,24})(?![a-z0-9-])/g)) {
    const name = match[1]!;
    if (swarm.members.some((member) => member.name === name) && !found.includes(name)) found.push(name);
  }
  return found;
}

function handle(request: Record<string, unknown>): Record<string, unknown> | null {
  const id = request["id"];
  const fail = (code: string): Record<string, unknown> => ({ id, ok: false, code, message: `refused: ${code}` });
  const swarm = typeof request["swarm"] === "string" ? swarms.get(request["swarm"]) : undefined;
  clock += 1;
  switch (request["op"]) {
    case "echo":
      setTimeout(() => out({ id, ok: true, value: request["value"] }), Number(request["delay_ms"] ?? 0));
      return null;
    case "crash":
      process.exit(1);
    case "create": {
      if (typeof request["title"] !== "string" || request["title"] === "") return fail("invalid_title");
      const next: Swarm = { id: `sw-${(++made).toString(16).padStart(8, "0")}`, title: request["title"], project: String(request["project"]), created_at: clock, closed_at: null, members: [], last_seq: 0, stall: null };
      swarms.set(next.id, next);
      boards.set(next.id, []);
      return { id, ok: true, swarm: next };
    }
    case "list": return { id, ok: true, swarms: [...swarms.values()].reverse() };
    case "tick": return { id, ok: true, stalls: [] };
  }
  if (!swarm) return fail("unknown_swarm");
  const member = (name: unknown): Member | undefined => swarm.members.find((entry) => entry.name === name);
  switch (request["op"]) {
    case "get": return { id, ok: true, swarm };
    case "close": swarm.closed_at = clock; out({ event: "swarm", swarm }); return { id, ok: true, swarm };
    case "add": {
      if (swarm.closed_at !== null) return fail("closed");
      if (typeof request["name"] !== "string" || !NAME.test(request["name"])) return fail("invalid_name");
      if (member(request["name"])) return fail("name_taken");
      if (!["coordinator", "worker", "verifier"].includes(String(request["role"]))) return fail("invalid_role");
      if (request["role"] === "coordinator" && swarm.members.some((entry) => entry.role === "coordinator" && entry.state !== "stopped")) return fail("second_coordinator");
      swarm.members.push({ name: request["name"], role: String(request["role"]), bot_id: String(request["bot_id"]), state: "resting", brief: String(request["brief"]), joined_at: clock, state_at: clock, read_seq: 0 });
      out({ event: "swarm", swarm });
      return { id, ok: true, swarm };
    }
    case "remove": {
      const found = member(request["name"]);
      if (!found) return fail("unknown_member");
      found.state = "stopped";
      out({ event: "swarm", swarm });
      return { id, ok: true, swarm };
    }
    case "state": {
      const found = member(request["name"]);
      if (!found) return fail("unknown_member");
      if (!["working", "resting", "asking", "stopped"].includes(String(request["state"]))) return fail("invalid_state");
      found.state = String(request["state"]);
      found.state_at = clock;
      out({ event: "swarm", swarm });
      return { id, ok: true, swarm };
    }
    case "post": {
      if (swarm.closed_at !== null) return fail("closed");
      const from = String(request["from"]);
      if (from !== "owner" && from !== "engine" && (member(from)?.state ?? "stopped") === "stopped") return fail("unknown_member");
      if (typeof request["text"] !== "string" || request["text"].trim() === "") return fail("invalid_text");
      const post: Post = { seq: swarm.last_seq + 1, from, text: request["text"], mentions: mentions(request["text"], swarm), at: clock };
      swarm.last_seq = post.seq;
      boards.get(swarm.id)!.push(post);
      out({ event: "post", swarm: swarm.id, post });
      for (const wait of waits.splice(0)) {
        const matched = wait.swarm === swarm.id && post.seq > wait.since && (!wait.mentions || post.mentions.includes(wait.name));
        if (matched) wait.done([post]); else waits.push(wait);
      }
      return { id, ok: true, post };
    }
    case "read": {
      if (request["for"] !== undefined && !member(request["for"])) return fail("unknown_member");
      const since = Number(request["since"] ?? 0);
      const posts = boards.get(swarm.id)!.filter((post) => post.seq > since).slice(0, Number(request["limit"] ?? 200));
      const reader = member(request["for"]);
      if (reader) reader.read_seq = Math.max(reader.read_seq, posts.at(-1)?.seq ?? since);
      return { id, ok: true, posts, last_seq: swarm.last_seq };
    }
    case "wait": {
      const name = String(request["name"]);
      if (!member(name)) return fail("unknown_member");
      const since = Number(request["since"] ?? 0);
      const only = request["mentions_only"] === true;
      const ready = boards.get(swarm.id)!.filter((post) => post.seq > since && (!only || post.mentions.includes(name)));
      if (ready.length > 0) return { id, ok: true, posts: ready, timed_out: false };
      const timer = setTimeout(() => {
        const at = waits.indexOf(entry);
        if (at >= 0) waits.splice(at, 1);
        out({ id, ok: true, posts: [], timed_out: true });
      }, Number(request["timeout_ms"] ?? 0));
      const entry = { swarm: swarm.id, name, since, mentions: only, done: (posts: Post[]) => { clearTimeout(timer); out({ id, ok: true, posts, timed_out: false }); } };
      waits.push(entry);
      return null;
    }
    default:
      return fail("unknown_op");
  }
}

const decoder = new TextDecoder();
const reader = Bun.stdin.stream().getReader();
let buffer = "";
for (;;) {
  const { done, value } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  let end = buffer.indexOf("\n");
  while (end >= 0) {
    const line = buffer.slice(0, end);
    buffer = buffer.slice(end + 1);
    end = buffer.indexOf("\n");
    if (line.trim() === "") continue;
    const answer = handle(JSON.parse(line) as Record<string, unknown>);
    if (answer !== null) out(answer);
  }
}
process.exit(0);

export {};
