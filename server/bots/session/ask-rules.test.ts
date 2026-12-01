// Ask rules reach Claude through the SDK's `settings` option, beside Code Mode's env (2026-12-02: a swarm
// member's `swarm add` ran with no card, through its home's `Bash(./tw-bot:*)` allow rule).
import { expect, test } from "bun:test";

import type { CanUseTool } from "@anthropic-ai/claude-agent-sdk";
import { buildQueryOptions, type ClaudeLaunch } from "./connection.ts";

const launch = (over: Partial<ClaudeLaunch> = {}): ClaudeLaunch => ({
  cwd: "/bots/b1", env: { PATH: "/usr/bin" }, binary: "/opt/claude", sessionId: "11111111-2222-4333-8444-555555555555",
  resume: false, appendSystemPrompt: "", permissionMode: "ask", ...over,
});
const hooks = { spawn: () => { throw new Error("unused"); }, canUseTool: (async () => null) as unknown as CanUseTool };
const ASK = ["Bash(./tw-bot swarm add:*)", "Bash(./tw-bot swarm remove:*)"];

test("ask rules go in settings.permissions.ask; none, no settings", () => {
  expect(buildQueryOptions(launch(), hooks).settings).toBeUndefined();
  expect(buildQueryOptions(launch({ askRules: [] }), hooks).settings).toBeUndefined();
  expect(buildQueryOptions(launch({ askRules: ASK }), hooks).settings).toEqual({ permissions: { ask: ASK } });
});

test("ask rules and Code Mode share the settings option", () => {
  expect(buildQueryOptions(launch({ askRules: ASK, codeMode: true }), hooks).settings)
    .toEqual({ env: { CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: "1" }, permissions: { ask: ASK } });
  expect(buildQueryOptions(launch({ codeMode: true }), hooks).settings).toEqual({ env: { CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: "1" } });
});
