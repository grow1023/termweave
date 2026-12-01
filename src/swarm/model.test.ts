import { describe, expect, it } from "bun:test";
import type { SwarmMember, SwarmPost } from "../../shared/swarm.ts";
import { countByState, isAtBottom, mergePosts, nameTaken, removable, shouldPoll, shouldSend, splitMentions } from "./model.ts";

const member = (name: string, state: SwarmMember["state"]): SwarmMember =>
  ({ name, role: "worker", bot_id: `b-${name}`, state, brief: "", joined_at: 0, state_at: 0, read_seq: 0 });
const post = (seq: number, text = "x"): SwarmPost => ({ seq, from: "owner", text, mentions: [], at: seq });

describe("splitMentions", () => {
  it("marks each listed @name and keeps the text around it", () => {
    expect(splitMentions("hi @bob and @amy-2.", ["bob", "amy-2"])).toEqual([
      { kind: "text", text: "hi " }, { kind: "mention", name: "bob" }, { kind: "text", text: " and " },
      { kind: "mention", name: "amy-2" }, { kind: "text", text: "." },
    ]);
  });
  it("does not mark a name inside a longer handle or an address", () => {
    expect(splitMentions("@bob-2 mail@bob", ["bob"])).toEqual([{ kind: "text", text: "@bob-2 mail@bob" }]);
  });
  it("never marks @owner or a name the engine did not list", () => {
    expect(splitMentions("@owner @carl", ["bob"])).toEqual([{ kind: "text", text: "@owner @carl" }]);
  });
  it("marks a mention at the very start and the very end, and Korean around it", () => {
    expect(splitMentions("@bob 확인해 주세요 @amy", ["bob", "amy"])).toEqual([
      { kind: "mention", name: "bob" }, { kind: "text", text: " 확인해 주세요 " }, { kind: "mention", name: "amy" },
    ]);
  });
  it("gives an empty list for empty text", () => {
    expect(splitMentions("", ["bob"])).toEqual([]);
  });
});

describe("countByState", () => {
  it("counts each state and keeps zeros", () => {
    expect(countByState([member("a", "working"), member("b", "working"), member("c", "stopped")]))
      .toEqual({ working: 2, asking: 0, resting: 0, stopped: 1 });
    expect(countByState([])).toEqual({ working: 0, asking: 0, resting: 0, stopped: 0 });
  });
});

describe("mergePosts", () => {
  it("adds only new posts, in seq order, and leaves the input untouched", () => {
    const shown = [post(1), post(2)];
    const merged = mergePosts(shown, [post(4), post(2), post(3)]);
    expect(merged.map((p) => p.seq)).toEqual([1, 2, 3, 4]);
    expect(shown.map((p) => p.seq)).toEqual([1, 2]);
  });
  it("keeps the same array when nothing is new", () => {
    const shown = [post(1)];
    expect(mergePosts(shown, [post(1)])).toBe(shown);
  });
});

describe("shouldPoll (the polling stop rule)", () => {
  it("polls only while the view is open and the tab is visible", () => {
    expect(shouldPoll({ open: true, hidden: false })).toBe(true);
    expect(shouldPoll({ open: true, hidden: true })).toBe(false);
    expect(shouldPoll({ open: false, hidden: false })).toBe(false);
    expect(shouldPoll({ open: false, hidden: true })).toBe(false);
  });
});

describe("isAtBottom", () => {
  it("is true within the slack, false above it", () => {
    expect(isAtBottom({ scrollTop: 480, scrollHeight: 1000, clientHeight: 500 })).toBe(true);
    expect(isAtBottom({ scrollTop: 300, scrollHeight: 1000, clientHeight: 500 })).toBe(false);
  });
});

describe("shouldSend", () => {
  const key = (over: Partial<Parameters<typeof shouldSend>[0]>) => ({ key: "Enter", shiftKey: false, isComposing: false, keyCode: 13, ...over });
  it("sends on Enter only", () => {
    expect(shouldSend(key({}))).toBe(true);
    expect(shouldSend(key({ shiftKey: true }))).toBe(false);
    expect(shouldSend(key({ key: "a", keyCode: 65 }))).toBe(false);
  });
  it("never sends while an IME composes (isComposing or keyCode 229)", () => {
    expect(shouldSend(key({ isComposing: true }))).toBe(false);
    expect(shouldSend(key({ keyCode: 229 }))).toBe(false);
  });
});

describe("roster helpers", () => {
  it("a stopped member cannot be removed again; every roster name is taken", () => {
    expect(removable(member("a", "stopped"))).toBe(false);
    expect(removable(member("a", "resting"))).toBe(true);
    expect(nameTaken([member("a", "stopped")], "a")).toBe(true);
    expect(nameTaken([member("a", "stopped")], "b")).toBe(false);
  });
});
