import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { SettingsProvider } from "../../../lib/settings.ts";
import type { NativeChatToolCallBlock } from "../shared/index.ts";
import { ToolLine } from "./ToolLine.tsx";

/** English, with no stored settings: as TeamFolders.test.ts renders under the settings provider. */
function html(block: NativeChatToolCallBlock): string {
  const languages = Object.getOwnPropertyDescriptor(navigator, "languages");
  Object.defineProperty(navigator, "languages", { configurable: true, value: ["en"] });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: { getItem: () => null } } });
  try {
    return renderToStaticMarkup(createElement(SettingsProvider, { children: createElement(ToolLine, { block }) }));
  } finally {
    if (languages) Object.defineProperty(navigator, "languages", languages);
    else Reflect.deleteProperty(navigator, "languages");
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
}

const agent = (subagent?: NativeChatToolCallBlock["subagent"]): NativeChatToolCallBlock => ({
  type: "tool-call", name: "Agent", callId: "a1", summary: "Count files", input: { description: "Count files" }, ...(subagent ? { subagent } : {}),
});
const glob: NativeChatToolCallBlock = { type: "tool-call", name: "Glob", callId: "g1", summary: "**/*", input: { pattern: "**/*" } };

test("a sub-agent's row says its state and opens to its calls while it still runs", () => {
  const running = html(agent({ state: "running", calls: [glob] }));
  expect(running).toContain('data-subagent-state="running"');
  expect(running).toContain(">Running<");
  // no output yet, yet the row opens: its sub-agent's calls are its detail
  expect(running).toContain('aria-expanded="false"');
  const failed = html(agent({ state: "failed", calls: [] }));
  expect(failed).toContain('data-subagent-state="failed"');
  expect(failed).toContain(">Failed<");
  expect(html(agent({ state: "completed", calls: [] }))).toContain(">Done<");
});

test("a call that ran no sub-agent shows no state", () => {
  expect(html(agent())).not.toContain("data-subagent-state");
});
