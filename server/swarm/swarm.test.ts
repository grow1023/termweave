import { afterEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { BotChatStatus, MessageFrom } from "../../shared/bots/chat.ts";
import type { Swarm } from "../../shared/swarm.ts";
import { handleBotCliRequest } from "../bots/api.ts";
import { BotRuntime } from "../bots/runtime.ts";
import type { ClaudeConnection, ClaudeHandlers, ClaudeLaunch } from "../bots/session/connection.ts";
import { BotJournal } from "../bots/session/journal.ts";
import { BotSessionHost } from "../bots/session/session.ts";
import { BotStore } from "../bots/store.ts";
import { swarmBots } from "./bots.ts";
import { SwarmEngine, SwarmError } from "./engine.ts";
import { handleSwarmCli, handleSwarmRequest, statusOf } from "./routes.ts";
import { memberState, SwarmService, type SwarmBots } from "./service.ts";

const FAKE = [process.execPath, join(import.meta.dir, "engine.fake.ts")];
const dirs: string[] = [];
const stops: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const temp = (): string => { const dir = mkdtempSync(join(tmpdir(), "tw-swarm-")); dirs.push(dir); return dir; };

async function until(check: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out");
    await Bun.sleep(5);
  }
}

function engine(extra: Partial<ConstructorParameters<typeof SwarmEngine>[0]> = {}): SwarmEngine {
  const made = new SwarmEngine({ dir: temp(), command: FAKE, ...extra });
  stops.push(() => made.stop());
  return made;
}

/** Stand-in bots: session bots whose chat status the test sets; what reaches each chat is kept. */
function fakeBots() {
  const bots = new Map<string, { id: string; runtime: "pane" | "session"; repo: string | null }>();
  const statuses = new Map<string, BotChatStatus>();
  const told: Array<{ id: string; text: string; from: MessageFrom }> = [];
  const removed: string[] = [];
  const stopped: string[] = [];
  let made = 0;
  const api: SwarmBots = {
    bot: (id) => bots.get(id),
    status: (id) => (bots.get(id)?.runtime === "session" ? statuses.get(id) ?? "offline" : null),
    create: async (input) => { const id = `b${++made}`; bots.set(id, { id, runtime: "session", repo: input.repo }); return id; },
    remove: (id) => { bots.delete(id); removed.push(id); },
    tell: async (id, text, from) => { told.push({ id, text, from }); },
    stop: async (id) => { stopped.push(id); },
  };
  return { api, bots, statuses, told, removed, stopped };
}

function service() {
  const bots = fakeBots();
  const swarms = new SwarmService({ dir: temp(), command: FAKE, bots: bots.api, tickMs: 60_000 });
  stops.push(() => swarms.stop());
  const http = async (method: string, path: string, body?: unknown, readOnly = false): Promise<{ status: number; json: Record<string, unknown> }> => {
    const url = new URL(`http://x${path}`);
    const response = await handleSwarmRequest(new Request(url, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), url, swarms, readOnly);
    if (response === null) throw new Error("not a swarm route");
    return { status: response.status, json: await response.json() as Record<string, unknown> };
  };
  const cli = async (action: string, botId: string, input: Record<string, unknown> = {}) => {
    const response = await handleSwarmCli(action, botId, input, swarms);
    return { status: response.status, json: await response.json() as Record<string, unknown> };
  };
  /** a swarm with a coordinator @lead and a worker @ann, both made as new session bots */
  const team = async (): Promise<{ swarm: Swarm; lead: string; ann: string }> => {
    const swarm = (await http("POST", "/api/swarms", { title: "Fix login", project: "/repo" })).json["swarm"] as Swarm;
    await http("POST", `/api/swarms/${swarm.id}/members`, { name: "lead", role: "coordinator", brief: "Plan it." });
    const added = (await http("POST", `/api/swarms/${swarm.id}/members`, { name: "ann", role: "worker", brief: "Write it." })).json["swarm"] as Swarm;
    const byName = (name: string): string => added.members.find((member) => member.name === name)!.bot_id;
    return { swarm: added, lead: byName("lead"), ann: byName("ann") };
  };
  return { swarms, bots, http, cli, team };
}

describe("swarm engine process", () => {
  it("matches answers that come out of order", async () => {
    const made = engine();
    const slow = made.call("echo", { value: "slow", delay_ms: 150 });
    const fast = made.call("echo", { value: "fast", delay_ms: 0 });
    const order: string[] = [];
    await Promise.all([slow.then((a) => order.push(String(a["value"]))), fast.then((a) => order.push(String(a["value"])))]);
    expect(order).toEqual(["fast", "slow"]);
    expect(await slow).toEqual({ value: "slow" });
  });

  it("passes a refusal on with its code", async () => {
    const made = engine();
    await expect(made.call("get", { swarm: "sw-00000000" })).rejects.toMatchObject({ code: "unknown_swarm" });
  });

  it("starts again once after a crash, and stays stopped after a second one soon after", async () => {
    let starts = 0;
    const made = engine({ onStart: () => { starts++; } });
    await made.call("list");
    const waiting = made.call("echo", { value: "never", delay_ms: 5_000 }).catch((error: unknown) => error);
    await expect(made.call("crash")).rejects.toMatchObject({ code: "engine_crashed" });
    expect(await waiting).toMatchObject({ code: "engine_crashed" });
    await until(() => starts === 2);
    expect(made.running()).toBe(true);
    expect(await made.call("echo", { value: "back" })).toEqual({ value: "back" });
    await expect(made.call("crash")).rejects.toMatchObject({ code: "engine_crashed" });
    await expect(made.call("list")).rejects.toMatchObject({ code: "engine_failed" });
    expect(starts).toBe(2);
  });

  it("refuses every call with engine_missing when there is no binary", async () => {
    const made = new SwarmEngine({ dir: temp(), env: { TERMWEAVE_SWARM_ENGINE: join(temp(), "no-such-binary") } });
    expect(made.command()).toBeNull();
    await expect(made.call("list")).rejects.toMatchObject({ code: "engine_missing" });
    const fallback = new SwarmEngine({ dir: temp(), env: {}, serverDir: join(temp(), "server") });
    await expect(fallback.call("list")).rejects.toBeInstanceOf(SwarmError);
  });

  it("ends the process when the server stops", async () => {
    const made = engine();
    await made.call("list");
    await made.stop();
    expect(made.running()).toBe(false);
    await expect(made.call("list")).rejects.toMatchObject({ code: "engine_stopped" });
  });
});

describe("swarm routes", () => {
  it("lists, creates, reads and closes a swarm", async () => {
    const { http } = service();
    const created = await http("POST", "/api/swarms", { title: "Fix login", project: "/repo" });
    expect(created.status).toBe(200);
    const swarm = created.json["swarm"] as Swarm;
    expect(swarm).toMatchObject({ title: "Fix login", project: "/repo", closed_at: null, members: [], stall: null });
    expect(Object.keys(swarm).sort()).toEqual(["closed_at", "created_at", "id", "last_seq", "members", "project", "stall", "title"]);
    expect((await http("GET", "/api/swarms")).json["swarms"]).toEqual([swarm]);
    expect((await http("GET", `/api/swarms/${swarm.id}`)).json["swarm"]).toEqual(swarm);
    const closed = await http("POST", `/api/swarms/${swarm.id}/close`);
    expect((closed.json["swarm"] as Swarm).closed_at).not.toBeNull();
  });

  it("adds a member as a new session bot in the swarm's project, and an existing session bot by id", async () => {
    const { http, bots } = service();
    const swarm = (await http("POST", "/api/swarms", { title: "T", project: "/repo" })).json["swarm"] as Swarm;
    const added = await http("POST", `/api/swarms/${swarm.id}/members`, { name: "ann", role: "worker", brief: "Write it." });
    expect(added.status).toBe(200);
    const member = (added.json["swarm"] as Swarm).members[0]!;
    expect(member).toMatchObject({ name: "ann", role: "worker", state: "resting", brief: "Write it." });
    expect(bots.bots.get(member.bot_id)).toEqual({ id: member.bot_id, runtime: "session", repo: "/repo" });
    expect(bots.told).toEqual([{ id: member.bot_id, text: expect.stringContaining("You joined swarm"), from: { kind: "termweave", label: "swarm" } }]);
    bots.bots.set("own", { id: "own", runtime: "session", repo: null });
    const byId = await http("POST", `/api/swarms/${swarm.id}/members`, { name: "bob", role: "verifier", brief: "Check it.", bot_id: "own" });
    expect((byId.json["swarm"] as Swarm).members[1]).toMatchObject({ name: "bob", bot_id: "own" });
    bots.bots.set("pane", { id: "pane", runtime: "pane", repo: null });
    expect((await http("POST", `/api/swarms/${swarm.id}/members`, { name: "cid", role: "worker", brief: "x", bot_id: "pane" })).json).toEqual({ error: { code: "not_session_bot", message: expect.any(String) } });
    expect((await http("POST", `/api/swarms/${swarm.id}/members`, { name: "cid", role: "worker", brief: "x", bot_id: "gone" })).status).toBe(404);
  });

  it("takes the new bot away again when the engine refuses the member", async () => {
    const { http, bots } = service();
    const swarm = (await http("POST", "/api/swarms", { title: "T", project: "/repo" })).json["swarm"] as Swarm;
    await http("POST", `/api/swarms/${swarm.id}/members`, { name: "ann", role: "worker", brief: "x" });
    const again = await http("POST", `/api/swarms/${swarm.id}/members`, { name: "ann", role: "worker", brief: "x" });
    expect(again.status).toBe(400);
    expect(again.json).toEqual({ error: { code: "name_taken", message: expect.any(String) } });
    expect(bots.removed).toEqual(["b2"]);
    expect([...bots.bots.keys()]).toEqual(["b1"]);
  });

  it("removes a member, reads and writes the board", async () => {
    const { http, team, bots } = service();
    const { swarm } = await team();
    const posted = await http("POST", `/api/swarms/${swarm.id}/board`, { text: "Start with the form, @ann." });
    expect(posted.json["post"]).toMatchObject({ seq: 1, from: "owner", mentions: ["ann"] });
    const board = await http("GET", `/api/swarms/${swarm.id}/board?since=0&limit=10`);
    expect(board.json).toEqual({ posts: [posted.json["post"]], last_seq: 1 });
    const removed = await http("DELETE", `/api/swarms/${swarm.id}/members/ann`);
    const ann = (removed.json["swarm"] as Swarm).members.find((member) => member.name === "ann");
    expect(ann?.state).toBe("stopped");
    // a removed member's running turn is interrupted, and only that member's
    expect(bots.stopped).toEqual([ann!.bot_id]);
  });

  it("maps refusals to 400, 403, 404 and 503", async () => {
    const { http } = service();
    expect((await http("POST", "/api/swarms", { title: "", project: "/repo" })).status).toBe(400);
    expect((await http("POST", "/api/swarms", { title: 5, project: "/repo" })).status).toBe(400);
    expect((await http("GET", "/api/swarms/sw-0000abcd")).status).toBe(404);
    expect((await http("GET", "/api/swarms/not-an-id")).status).toBe(404);
    expect((await http("DELETE", "/api/swarms/sw-0000abcd/members/ann")).status).toBe(404);
    expect((await http("GET", "/api/swarms/sw-0000abcd/board?limit=9999")).status).toBe(400);
    const readOnly = await http("POST", "/api/swarms", { title: "T", project: "/repo" }, true);
    expect(readOnly).toEqual({ status: 403, json: { error: { code: "read_only", message: expect.any(String) } } });
    expect((await http("GET", "/api/swarms", undefined, true)).status).toBe(200);
    const missing = new SwarmService({ dir: temp(), env: { TERMWEAVE_SWARM_ENGINE: join(temp(), "none") }, bots: fakeBots().api });
    const url = new URL("http://x/api/swarms");
    const response = (await handleSwarmRequest(new Request(url), url, missing, false))!;
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: "engine_missing", message: expect.any(String) } });
    expect(statusOf("engine_crashed")).toBe(503);
    expect(await handleSwarmRequest(new Request("http://x/api/bots"), new URL("http://x/api/bots"), missing, false)).toBeNull();
  });
});

describe("swarm members", () => {
  it("maps chat status to member state", () => {
    expect(memberState("working")).toBe("working");
    expect(memberState("done")).toBe("resting");
    expect(memberState("offline")).toBe("resting");
    expect(memberState("blocked")).toBe("asking");
    expect(memberState("waiting")).toBe("asking");
  });

  it("sends a member's new state to the engine when its chat status moves, and stops a member whose bot is gone", async () => {
    const { swarms, bots, team } = service();
    const { swarm, ann } = await team();
    const state = async (name: string) => (await swarms.get(swarm.id)).members.find((member) => member.name === name)?.state;
    bots.statuses.set(ann, "working");
    swarms.botStatusChanged(ann);
    await Bun.sleep(50);
    expect(await state("ann")).toBe("working");
    bots.statuses.set(ann, "blocked");
    swarms.botStatusChanged(ann);
    await Bun.sleep(50);
    expect(await state("ann")).toBe("asking");
    bots.bots.delete(ann);
    swarms.botStatusChanged();
    await Bun.sleep(50);
    expect(await state("ann")).toBe("stopped");
  });

  it("delivers a mention to a resting member's chat and not to a working one; the coordinator gets engine posts", async () => {
    const { swarms, bots, team } = service();
    const { swarm, lead, ann } = await team();
    bots.bots.set("bob", { id: "bob", runtime: "session", repo: null });
    await swarms.addMember(swarm.id, { name: "bob", role: "worker", brief: "x", botId: "bob" });
    bots.told.length = 0;
    bots.statuses.set("bob", "working");
    await swarms.post(swarm.id, "lead", "@ann and @bob: go");
    await until(() => bots.told.length >= 1);
    await Bun.sleep(30);
    expect(bots.told).toEqual([{ id: ann, text: "[swarm Fix login] @lead: @ann and @bob: go", from: { kind: "termweave", label: "swarm" } }]);
    bots.told.length = 0;
    bots.statuses.set(lead, "working");
    await swarms.post(swarm.id, "engine", "[stall] @lead nobody is working");
    await until(() => bots.told.length >= 1);
    await Bun.sleep(30);
    expect(bots.told.map((entry) => entry.id)).toEqual([lead]);
  });
});

describe("tw-bot swarm", () => {
  it("lets only the coordinator add and remove members", async () => {
    const { cli, team } = service();
    const { lead, ann } = await team();
    const refused = await cli("add", ann, { name: "cid", role: "worker", brief: "x" });
    expect(refused).toEqual({ status: 403, json: { error: { code: "not_coordinator", message: expect.any(String) } } });
    expect((await cli("remove", ann, { name: "lead" })).status).toBe(403);
    const added = await cli("add", lead, { name: "cid", role: "worker", brief: "x" });
    expect(added.status).toBe(200);
    expect((added.json["swarm"] as Swarm).members.map((member) => member.name)).toEqual(["lead", "ann", "cid"]);
    expect(((await cli("remove", lead, { name: "cid" })).json["swarm"] as Swarm).members[2]?.state).toBe("stopped");
  });

  it("acts as the calling bot in its own swarm only, whatever the body names", async () => {
    const { cli, http, team } = service();
    const { swarm, ann } = await team();
    const other = (await http("POST", "/api/swarms", { title: "Other", project: "/repo" })).json["swarm"] as Swarm;
    const posted = await cli("post", ann, { text: "done with the form", swarm: other.id, from: "lead" });
    expect(posted.json["post"]).toMatchObject({ from: "ann", text: "done with the form" });
    expect(((await http("GET", `/api/swarms/${swarm.id}/board`)).json["posts"] as unknown[]).length).toBe(1);
    expect(((await http("GET", `/api/swarms/${other.id}/board`)).json["posts"] as unknown[]).length).toBe(0);
    const status = await cli("status", ann);
    expect(status.json).toMatchObject({ you: "ann", swarm: { id: swarm.id } });
    const read = await cli("read", ann);
    expect(read.json).toMatchObject({ posts: [{ seq: 1 }], last_seq: 1 });
    expect((await cli("post", "stranger", { text: "hi" })).status).toBe(403);
  });

  it("waits for a mention", async () => {
    const { cli, swarms, team } = service();
    const { swarm, ann } = await team();
    const waiting = cli("wait", ann, { mentions: true, timeout_ms: 2_000 });
    await Bun.sleep(50);
    await swarms.post(swarm.id, "lead", "not for her");
    await swarms.post(swarm.id, "lead", "@ann your turn");
    expect((await waiting).json).toMatchObject({ posts: [{ text: "@ann your turn" }], timed_out: false });
    expect((await cli("wait", ann, { timeout_ms: 999_999 })).status).toBe(400);
  });

  it("waits after what the bot read in the same turn, not from a stale read mark", async () => {
    const { cli, swarms, team } = service();
    const { swarm, ann } = await team();
    await swarms.post(swarm.id, "lead", "@ann first");
    expect((await cli("read", ann)).json).toMatchObject({ posts: [{ seq: 1 }] });
    expect((await cli("wait", ann, { mentions: true, timeout_ms: 100 })).json).toMatchObject({ posts: [], timed_out: true });
  });

  it("reaches the swarm through the bot CLI route with the bot's own secret", async () => {
    const { swarms, team } = service();
    const { ann } = await team();
    const store = new BotStore(temp());
    const secret = store.addBot({ id: ann, name: "ann", agent: "claude", home: "/h", repo: null, paused: false, paneId: null, createdAt: "2026-12-01T00:00:00Z", runtime: "session" });
    const request = new Request("http://x/api/bot-cli/swarm-status", { method: "POST", headers: { authorization: `Bearer ${secret}` }, body: "{}" });
    const response = await handleBotCliRequest(request, "/api/bot-cli/swarm-status", true, {} as BotRuntime, store, async () => [], undefined, (action, botId, input) => handleSwarmCli(action, botId, input, swarms));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ you: "ann" });
    const without = await handleBotCliRequest(new Request("http://x/api/bot-cli/swarm-status", { method: "POST", headers: { authorization: `Bearer ${secret}` }, body: "{}" }), "/api/bot-cli/swarm-status", true, {} as BotRuntime, store, async () => []);
    expect(without.status).toBe(400);
  });
});

describe("swarm members on the real bot runtime", () => {
  /** BotRuntime and BotSessionHost as the server builds them, with a stand-in Claude connection that never answers */
  function realBots() {
    const root = temp();
    const store = new BotStore(join(root, "state"));
    const journal = new BotJournal(join(root, "state", "bot-journal.sqlite"));
    const open = async (launch: ClaudeLaunch, handlers: ClaudeHandlers): Promise<ClaudeConnection> => {
      let ended = false;
      return {
        sessionId: launch.sessionId, pid: 1, exited: new Promise<Error>(() => {}), send: async () => {},
        interrupt: async () => ({ cancelled: true }), setPermissionMode: async () => {}, setModel: async () => {}, setEffort: async () => {}, models: async () => [],
        close: async () => { if (!ended) { ended = true; handlers.onExit(new Error("closed"), true); } },
      };
    };
    const sessions = new BotSessionHost({ journal, store, env: async () => ({ PATH: "/usr/bin" }), changed: () => {}, statusChanged: () => {}, notify: async () => {}, paneLive: async () => false, open, resolveBinary: () => "/opt/claude" });
    stops.push(async () => { await sessions.closeAll(); journal.close(); });
    const never = async (): Promise<never> => { throw new Error("no terminals in this test"); };
    const runtime = new BotRuntime({
      store, homeRoot: join(root, "homes"), serverUrl: () => "http://127.0.0.1:1", cliPath: "/opt/termweave/server/bots/cli.ts",
      createWorkspace: never, startAgent: never, submit: never, pressEnter: never, paneAlive: async () => false, readTail: async () => "",
      snapshot: async () => ({ panes: [], workspaces: [] }), sendKeys: never, closePane: never, git: never, notify: async () => {}, changed: () => {}, sessions,
    });
    const swarms = new SwarmService({ dir: temp(), command: FAKE, bots: swarmBots(store, runtime, sessions) });
    stops.unshift(() => swarms.stop());
    const repo = join(root, "repo");
    mkdirSync(join(repo, ".git"), { recursive: true });
    const mail = (botId: string) => { const chat = journal.chat(botId); return chat === null ? [] : journal.submissions(chat.sessionId); };
    return { swarms, store, repo, root, mail };
  }

  it("makes a session bot that gets the swarm's join message and no greeting", async () => {
    const { swarms, store, repo, mail } = realBots();
    const swarm = await swarms.create("Fix login", repo);
    const added = await swarms.addMember(swarm.id, { name: "ann", role: "worker", brief: "Write the form." });
    const bot = store.bot(added.members[0]!.bot_id)!;
    expect(bot).toMatchObject({ name: `${swarm.id}-ann`, agent: "claude", runtime: "session", repo });
    expect(bot.permissionMode).toBeUndefined();
    await until(() => mail(bot.id).length > 0);
    expect(mail(bot.id).map((entry) => ({ text: entry.text, from: entry.from }))).toEqual([{ text: expect.stringContaining("Write the form."), from: { kind: "termweave", label: "swarm" } }]);
    expect(mail(bot.id).some((entry) => entry.text.includes("You were just created"))).toBe(false);
  });

  it("refuses a swarm in a folder that is no git repository, and answers a refused bot as a 400 with the bot's code", async () => {
    const { swarms, root } = realBots();
    const created = new URL("http://x/api/swarms");
    const plain = (await handleSwarmRequest(new Request(created, { method: "POST", body: JSON.stringify({ title: "No git", project: join(root, "plain") }) }), created, swarms, false))!;
    expect(plain.status).toBe(400);
    expect(await plain.json()).toEqual({ error: { code: "invalid_project", message: expect.any(String) } });
    // the project stops being a repository after the swarm was made: the bot's refusal is passed on
    const repo = join(root, "gone");
    mkdirSync(join(repo, ".git"), { recursive: true });
    const swarm = await swarms.create("Was git", repo);
    rmSync(join(repo, ".git"), { recursive: true });
    const url = new URL(`http://x/api/swarms/${swarm.id}/members`);
    const response = (await handleSwarmRequest(new Request(url, { method: "POST", body: JSON.stringify({ name: "ann", role: "worker", brief: "x" }) }), url, swarms, false))!;
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: "invalid_repo", message: expect.any(String) } });
  });
});
