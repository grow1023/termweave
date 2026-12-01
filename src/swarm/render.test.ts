import { describe, expect, it } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { Swarm, SwarmPost } from "../../shared/swarm.ts";
import { SettingsProvider } from "../lib/settings.ts";
import { SwarmListView } from "./SwarmList.tsx";
import { SwarmBody, type SwarmTab } from "./SwarmView.tsx";

/** Renders inside the app's settings, in English or in `lang`, as src/components/TeamFolders.test.ts does. */
function render(element: ReactElement, lang = "en"): string {
  const languages = Object.getOwnPropertyDescriptor(navigator, "languages");
  Object.defineProperty(navigator, "languages", { configurable: true, value: [lang] });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: { getItem: () => null } } });
  try {
    return renderToStaticMarkup(createElement(SettingsProvider, { children: element }));
  } finally {
    if (languages) Object.defineProperty(navigator, "languages", languages);
    else Reflect.deleteProperty(navigator, "languages");
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
}

const swarm: Swarm = {
  id: "sw-0a1b2c3d", title: "Ship the login page", project: "/work/app", created_at: 1_700_000_000_000, closed_at: null, last_seq: 3,
  members: [
    { name: "lead", role: "coordinator", bot_id: "b1", state: "working", brief: "Plans the work.", joined_at: 1, state_at: 1, read_seq: 3 },
    { name: "bob", role: "worker", bot_id: "b2", state: "asking", brief: "Writes the form.", joined_at: 2, state_at: 2, read_seq: 2 },
    { name: "old", role: "verifier", bot_id: "b3", state: "stopped", brief: "", joined_at: 3, state_at: 3, read_seq: 0 },
  ],
  stall: { seq: 3, to: "lead", at: 1_700_000_100_000 },
};
const posts: SwarmPost[] = [
  { seq: 1, from: "owner", text: "@lead please start", mentions: ["lead"], at: 1_700_000_001_000 },
  { seq: 2, from: "bob", text: "done, ask @owner", mentions: [], at: 1_700_000_002_000 },
  { seq: 3, from: "engine", text: "[stall] @lead nobody is working", mentions: ["lead"], at: 1_700_000_100_000 },
];
const actions = {
  send: async () => null,
  members: { add: async () => null, remove: async () => null },
  close: async () => null,
};
const body = (tab: SwarmTab, readOnly = false, over: Partial<Swarm> = {}, lang = "en"): string =>
  render(createElement(SwarmBody, { swarm: { ...swarm, ...over }, posts, loaded: true, tab, onTab: () => {}, readOnly, actions }), lang);

describe("Board tab", () => {
  it("shows posts oldest first, marks mentions, sets the engine's post apart, and has a composer", () => {
    const html = body("board");
    expect(html.indexOf('data-seq="1"')).toBeLessThan(html.indexOf('data-seq="2"'));
    expect(html.indexOf('data-seq="2"')).toBeLessThan(html.indexOf('data-seq="3"'));
    expect(html).toContain('<mark class="swarm-mention">@lead</mark>');
    // @owner is never a mention
    expect(html).toContain("done, ask @owner");
    expect(html).toContain('data-from="engine"');
    expect(html).toContain("Stall notice");
    expect(html).toContain('aria-label="Post to the board"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('aria-selected="true"');
  });
  it("has no composer on a device that only watches, or in a closed swarm", () => {
    expect(body("board", true)).not.toContain("<textarea");
    expect(body("board", false, { closed_at: 1_700_000_200_000 })).not.toContain("<textarea");
  });
});

describe("Members tab", () => {
  it("lists name, role, state and brief, with Remove for live members only and Add", () => {
    const html = body("members");
    expect(html).toContain(">@lead<");
    expect(html).toContain("Coordinator");
    expect(html).toContain("Waits for approval");
    expect(html).toContain("Halted");
    expect(html).toContain("Writes the form.");
    expect(html).toContain('aria-label="Remove @lead"');
    expect(html).not.toContain('aria-label="Remove @old"');
    expect(html).toContain("Add member");
  });
  it("shows the Korean state words", () => {
    const html = body("members", false, {}, "ko");
    expect(html).toContain("작업 중");
    expect(html).toContain("승인 대기");
    expect(html).toContain("멈춤");
  });
  it("has no write controls on a device that only watches", () => {
    const html = body("members", true);
    expect(html).not.toContain("Remove");
    expect(html).not.toContain("Add member");
  });
});

describe("Overview tab", () => {
  it("shows counts by state, the stall notice and Close", () => {
    const html = body("overview");
    expect(html).toContain("Ship the login page");
    expect(html.match(/class="swarm-count-n">1</g)).toHaveLength(3);
    expect(html).toContain('class="swarm-count-n">0<');
    expect(html).toContain("The engine asked @lead");
    expect(html).toContain("Close swarm");
  });
  it("has no stall notice when stall is null, and no Close when watching", () => {
    expect(body("overview", false, { stall: null })).not.toContain("swarm-stall");
    expect(body("overview", true)).not.toContain("Close swarm");
  });
});

describe("Sidebar list", () => {
  it("says the engine is missing in one sentence, with no buttons", () => {
    const html = render(createElement(SwarmListView, { state: { kind: "engine_missing" }, readOnly: false, onOpen: () => {}, onNew: () => {}, onRetry: () => {} }));
    expect(html).toContain("The swarm engine is not installed on this server.");
    expect(html).not.toContain("<button");
  });
  it("shows nothing for a server without swarm routes", () => {
    expect(render(createElement(SwarmListView, { state: { kind: "absent" }, readOnly: false, onOpen: () => {}, onNew: () => {}, onRetry: () => {} }))).toBe("");
  });
  it("lists swarms with their title", () => {
    const html = render(createElement(SwarmListView, { state: { kind: "ready", swarms: [swarm] }, readOnly: true, onOpen: () => {}, onNew: () => {}, onRetry: () => {} }));
    expect(html).toContain("Ship the login page");
  });
});
