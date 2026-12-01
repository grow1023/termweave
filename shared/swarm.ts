// The swarm's shared shapes: the Rust engine (swarm-engine/) answers with them, the server passes them on,
// the page shows them. docs/swarm/CONTRACT.md is the source; a change there comes first.

/** working: a turn runs; resting: nothing runs and nobody waits on the owner; asking: an approval card or a
 *  question waits on the owner (not a stall); stopped: the member was removed or its chat ended. */
export type SwarmMemberState = "working" | "resting" | "asking" | "stopped";
export type SwarmRole = "coordinator" | "worker" | "verifier";

export interface SwarmMember {
  /** the handle used in mentions (@name): lowercase letters, digits and "-", 1-24 characters, unique in the swarm */
  name: string;
  role: SwarmRole;
  /** the session bot that runs this member */
  bot_id: string;
  state: SwarmMemberState;
  /** the public brief: the member's only context besides the board */
  brief: string;
  /** ms since the epoch */
  joined_at: number;
  state_at: number;
  /** the board seq this member has read up to */
  read_seq: number;
}

export interface SwarmPost {
  /** 1, 2, 3, ... per swarm, no gaps */
  seq: number;
  /** a member's name, "owner", or "engine" (stall notices) */
  from: string;
  text: string;
  /** member names found as @name in the text, in order, without duplicates */
  mentions: string[];
  at: number;
}

export interface SwarmStall {
  /** the engine's post that names the stall */
  seq: number;
  /** the member the notice is addressed to */
  to: string;
  at: number;
}

export interface Swarm {
  id: string;
  title: string;
  /** the project (git root) the swarm works in */
  project: string;
  created_at: number;
  /** the owner closed it: nothing is posted or added any more */
  closed_at: number | null;
  members: SwarmMember[];
  last_seq: number;
  /** the last stall the engine found, null when none or when it was cleared by a later post */
  stall: SwarmStall | null;
}

/** Engine limits; the server may not raise them. */
export const SWARM_LIMITS = { members: 6, titleChars: 80, briefChars: 4000, postChars: 8000, nameChars: 24 } as const;
