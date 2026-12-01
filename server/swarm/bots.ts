/** The swarm's view of the bots (SwarmBots) over the real bot store, runtime and session host. */
import { existsSync } from "node:fs";
import { join } from "node:path";

import type { BotRuntime } from "../bots/runtime.ts";
import type { BotSessionHost } from "../bots/session/session.ts";
import type { BotStore } from "../bots/store.ts";
import type { SwarmBots } from "./service.ts";

/** Members are ordinary session bots: the same permission mode, approval cards and slot limit as any bot. */
export function swarmBots(store: BotStore, runtime: BotRuntime, sessions: BotSessionHost): SwarmBots {
  return {
    bot: (id) => { const bot = store.bot(id); return bot ? { id: bot.id, runtime: bot.runtime ?? "pane", repo: bot.repo } : undefined; },
    status: (id) => (store.bot(id)?.runtime === "session" ? sessions.status(id) : null),
    create: async (input) => (await runtime.createBot({ ...input, agent: "claude", runtime: "session", greeting: null })).id,
    remove: (id) => runtime.removeBot(id),
    tell: (id, text, from) => runtime.tell(id, text, from),
    stop: (id) => sessions.stop(id),
    isProject: (path) => existsSync(join(path, ".git")),
  };
}
