// The swarm page's pure parts: how a post's text is cut for display, the state counts, the merge of
// board pages, and the rules for polling, scrolling and the composer's Enter. No rule of the swarm
// itself lives here: the engine found the mentions, the page only marks them.
import type { SwarmMember, SwarmMemberState, SwarmPost } from "../../shared/swarm.ts";

export const SWARM_STATES: readonly SwarmMemberState[] = ["working", "asking", "resting", "stopped"];

/** A run of a post's text: plain, or `@name` where name is one of the engine's mentions. */
export type PostPart = { kind: "text"; text: string } | { kind: "mention"; name: string };

const NAME_CHAR = /[a-z0-9-]/;

/**
 * Cuts `text` at each `@name` the engine listed in `mentions`, bounded by a non-name character on both
 * sides (the contract's rule), so `@bob` inside `@bob-2` or `mail@bob` stays text and `@owner` is never
 * marked (the engine never lists it).
 */
export function splitMentions(text: string, mentions: readonly string[]): PostPart[] {
  const names = new Set(mentions);
  const parts: PostPart[] = [];
  let plain = "";
  let i = 0;
  while (i < text.length) {
    const before = i === 0 ? "" : text[i - 1]!;
    if (text[i] === "@" && names.size > 0 && !NAME_CHAR.test(before)) {
      let end = i + 1;
      while (end < text.length && NAME_CHAR.test(text[end]!)) end += 1;
      const name = text.slice(i + 1, end);
      if (names.has(name)) {
        if (plain) parts.push({ kind: "text", text: plain });
        plain = "";
        parts.push({ kind: "mention", name });
        i = end;
        continue;
      }
    }
    plain += text[i];
    i += 1;
  }
  return plain ? [...parts, { kind: "text", text: plain }] : parts;
}

/** How many members are in each state; every state has a count, 0 included. */
export function countByState(members: readonly SwarmMember[]): Record<SwarmMemberState, number> {
  return members.reduce<Record<SwarmMemberState, number>>(
    (counts, member) => ({ ...counts, [member.state]: counts[member.state] + 1 }),
    { working: 0, asking: 0, resting: 0, stopped: 0 },
  );
}

/** Posts in seq order without duplicates: a page that overlaps what is shown adds only what is new. */
export function mergePosts(shown: readonly SwarmPost[], page: readonly SwarmPost[]): SwarmPost[] {
  const known = new Set(shown.map((post) => post.seq));
  const fresh = page.filter((post) => !known.has(post.seq));
  if (fresh.length === 0) return shown as SwarmPost[];
  return [...shown, ...fresh].sort((a, b) => a.seq - b.seq);
}

/** The board polls only while a swarm view is open and the browser tab is visible. */
export function shouldPoll(state: { open: boolean; hidden: boolean }): boolean {
  return state.open && !state.hidden;
}

export const POLL_MS = 1500;

/** The reader is at the bottom when less than `slack` pixels are left to scroll. */
export function isAtBottom(box: { scrollTop: number; scrollHeight: number; clientHeight: number }, slack = 24): boolean {
  return box.scrollHeight - box.scrollTop - box.clientHeight <= slack;
}

/** Enter sends; Shift+Enter makes a line; a key that ends an IME composition never sends. */
export function shouldSend(key: { key: string; shiftKey: boolean; isComposing: boolean; keyCode: number }): boolean {
  return key.key === "Enter" && !key.shiftKey && !key.isComposing && key.keyCode !== 229;
}

/** Members who can still be removed: a stopped member is already out. */
export function removable(member: SwarmMember): boolean {
  return member.state !== "stopped";
}

/** Live members, for the composer's hint of who can be mentioned. */
export function liveNames(members: readonly SwarmMember[]): string[] {
  return members.filter(removable).map((member) => member.name);
}

/** The names a new member may not take: every name in the roster, stopped ones too. */
export function nameTaken(members: readonly SwarmMember[], name: string): boolean {
  return members.some((member) => member.name === name);
}
