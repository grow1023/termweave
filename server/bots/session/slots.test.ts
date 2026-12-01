// The live-session cap when two starts arrive together (measured 2026-12-02: both closed the same idle
// session and both went, five live with a cap of four).
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { MessageFrom } from "../../../shared/bots/chat.ts";
import { BotStore } from "../store.ts";
import type { ClaudeConnection, ClaudeHandlers, ClaudeLaunch } from "./connection.ts";
import * as f from "./fixtures.ts";
import { BotJournal } from "./journal.ts";
import { BotSessionHost } from "./session.ts";
import type { TranslatorClock } from "./translate.ts";

interface FakeConn extends ClaudeConnection { handlers: ClaudeHandlers; sent: { text: string; uuid: string }[]; closed: boolean }

const clock: TranslatorClock = { now: () => 1_000, setTimer: () => 0, clearTimer: () => {} };
const owner: MessageFrom = { kind: "owner" };

let dir: string;
let journal: BotJournal;
let store: BotStore;
let conns: FakeConn[];
let host: BotSessionHost;

function fakeOpen(launch: ClaudeLaunch, handlers: ClaudeHandlers): Promise<ClaudeConnection> {
  let ended = false;
  const conn: FakeConn = {
    handlers, sent: [], closed: false, sessionId: launch.sessionId, pid: 4242, exited: new Promise<Error>(() => {}),
    async send(text, opts) { conn.sent = [...conn.sent, { text, uuid: opts.uuid }]; },
    async interrupt() { return { cancelled: true }; },
    async setPermissionMode() {},
    async setModel() {},
    async setEffort() {},
    async models() { return []; },
    async close() {
      // closing a real Claude takes a moment: the race needs the closing session to be still open meanwhile
      await Bun.sleep(5);
      conn.closed = true;
      if (!ended) { ended = true; handlers.onExit(new Error("closed"), true); }
    },
  };
  conns = [...conns, conn];
  return Promise.resolve(conn);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tw-slots-"));
  store = new BotStore(join(dir, "state"));
  journal = new BotJournal(join(dir, "state", "bot-journal.sqlite"));
  conns = [];
  host = new BotSessionHost({
    journal, store,
    env: async () => ({ PATH: "/usr/bin" }),
    changed: () => {},
    statusChanged: () => {},
    notify: async () => {},
    paneLive: async () => false,
    open: fakeOpen,
    resolveBinary: () => "/opt/claude",
    clock,
  });
});
afterEach(async () => {
  await host.closeAll();
  journal.close();
  rmSync(dir, { recursive: true, force: true });
});

function addBot(id: string): void {
  const home = join(dir, "homes", id);
  mkdirSync(home, { recursive: true });
  store.addBot({ id, name: `Bot ${id}`, agent: "claude", home, repo: null, paused: false, paneId: null, createdAt: "2026-12-02T00:00:00Z", runtime: "session" });
}

const settle = async (): Promise<void> => { for (let i = 0; i < 20; i++) await Bun.sleep(1); };
const waitsForSlot = (botId: string): boolean => journal.row(journal.chat(botId)!.sessionId, "status:host:wait:slot")?.body.kind === "status";
const open = (): number => conns.filter((conn) => !conn.closed).length;

test("two starts at the cap with one idle session: one goes, one waits, never more than 4 live", async () => {
  for (const id of ["b1", "b2", "b3", "b4", "b5", "b6"]) addBot(id);
  const first: Record<string, string> = {};
  // b1-b3 work; b4 has finished its turn and is idle
  for (const [at, id] of ["b1", "b2", "b3", "b4"].entries()) {
    first[id] = (await host.tell(id, "work", owner)).clientMessageId;
    feed(conns[at]!, f.plainTurn(first[id]!, "work", `m${id}`, ["ok"]).slice(0, 7));
  }
  feed(conns[3]!, f.plainTurn(first["b4"]!, "work", "mb4", ["ok"]).slice(7));
  expect(host.liveCount()).toBe(4);

  await Promise.all([host.tell("b5", "hi", owner), host.tell("b6", "hi", owner)]);
  await settle();
  expect(open()).toBeLessThanOrEqual(4);
  expect(host.liveCount()).toBeLessThanOrEqual(4);
  expect(conns[3]!.closed).toBe(true);
  expect(["b5", "b6"].filter(waitsForSlot)).toHaveLength(1);

  // the waiting start goes once a busy session finishes (retryWaiting), still within the cap
  feed(conns[0]!, f.plainTurn(first["b1"]!, "work", "mb1", ["ok"]).slice(7));
  await settle();
  expect(conns).toHaveLength(6);
  expect(open()).toBeLessThanOrEqual(4);
  expect(conns[5]!.sent.map((entry) => entry.text)).toEqual(["hi"]);
});

function feed(conn: FakeConn, frames: Record<string, unknown>[]): void { for (const frame of frames) conn.handlers.onFrame(frame); }
