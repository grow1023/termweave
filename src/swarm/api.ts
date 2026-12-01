// What the swarm screens read and call: the server's swarm routes (docs/swarm/CONTRACT.md, "Server").
// The page decides no rule; a refusal shows the engine's own message, in the owner's language where
// the code is one the owner meets here.
import type { Swarm, SwarmPost, SwarmRole } from "../../shared/swarm.ts";
import type { Translate } from "../lib/i18n.ts";

/** A refusal from the swarm routes: the server's code and its English text. */
export class SwarmApiError extends Error {
  constructor(readonly code: string | null, readonly status: number, message: string) { super(message); }
}

/** The server runs without the swarm engine (503 engine_missing): the page shows one sentence, no controls. */
export function isEngineMissing(failure: unknown): boolean {
  return failure instanceof SwarmApiError && (failure.code === "engine_missing" || (failure.code === null && failure.status === 503));
}

/** The server has no swarm routes at all (an older server): the page shows nothing. */
export function isNoRoutes(failure: unknown): boolean {
  return failure instanceof SwarmApiError && failure.code === "no_routes";
}

/** The owner's words for a refusal; any other refusal shows as it came. */
export function swarmErrorText(failure: unknown, t: Translate): string {
  const message = failure instanceof Error ? failure.message : String(failure);
  if (isEngineMissing(failure)) return t("The swarm engine is not installed on this server.");
  switch (failure instanceof SwarmApiError ? failure.code : null) {
    case "read_only": return t("This device can only watch.");
    case "invalid_title": return t("A title is 1 to 80 characters.");
    case "invalid_project":
    // making a member's session bot in the swarm's project (server/swarm/routes.ts passes the bot refusal on)
    case "invalid_repo": return t("This folder is not a git repository.");
    case "invalid_name": return t("A name is 1 to 24 lowercase letters, digits or dashes.");
    case "name_taken": return t("Another member has this name.");
    case "second_coordinator": return t("This swarm already has a coordinator.");
    case "too_many_members": return t("A swarm has 6 members at most.");
    case "invalid_brief": return t("A brief is 1 to 4,000 characters.");
    case "invalid_text": return t("A post is 1 to 8,000 characters.");
    case "closed": return t("This swarm is closed.");
    case "unknown_swarm": return t("This swarm is gone.");
    case "unknown_member": return t("This member is not in the swarm any more.");
    default: return message;
  }
}

type Body = Record<string, unknown>;

/** The refusal's code and text: `{error: {code, message}}` as the bots routes answer, or `{code, message}`. */
function refusal(status: number, body: Body): SwarmApiError {
  const inner = (typeof body.error === "object" && body.error !== null ? body.error : body) as Body;
  const code = typeof inner.code === "string" ? inner.code : typeof body.error === "string" ? body.error : null;
  const message = typeof inner.message === "string" ? inner.message : String(status);
  return new SwarmApiError(code, status, message);
}

async function call(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Body> {
  const response = await fetch(`/api/swarms${path}`, {
    method, cache: "no-store", signal,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const json: unknown = await response.json().catch(() => null);
  const result: Body = typeof json === "object" && json !== null && !Array.isArray(json) ? json as Body : { value: json };
  if (!response.ok) {
    // an HTML 404 from a server that has no swarm routes is not a refusal from the engine
    if (response.status === 404 && json === null) throw new SwarmApiError("no_routes", 404, "no swarm routes");
    throw refusal(response.status, result);
  }
  if (json === null) throw new SwarmApiError("no_routes", response.status, "not a swarm answer");
  return result;
}

function isSwarm(value: unknown): value is Swarm {
  return typeof value === "object" && value !== null && typeof (value as Swarm).id === "string" && Array.isArray((value as Swarm).members);
}

/** The swarm in an answer: `{swarm}` as the engine answers, or the swarm itself. */
function swarmOf(body: Body): Swarm {
  const value = isSwarm(body.swarm) ? body.swarm : body;
  if (!isSwarm(value)) throw new SwarmApiError("bad_answer", 200, "the server's answer holds no swarm");
  return value;
}

function swarmsOf(body: Body): Swarm[] {
  const list = Array.isArray(body.swarms) ? body.swarms : Array.isArray(body.value) ? body.value : null;
  if (list === null) throw new SwarmApiError("no_routes", 200, "the server's answer holds no swarm list");
  return list.filter(isSwarm);
}

export interface BoardPage { posts: SwarmPost[]; last_seq: number }

function boardOf(body: Body): BoardPage {
  const posts = Array.isArray(body.posts) ? body.posts as SwarmPost[] : [];
  const lastSeq = typeof body.last_seq === "number" ? body.last_seq : posts.reduce((max, post) => Math.max(max, post.seq), 0);
  return { posts, last_seq: lastSeq };
}

export interface NewMember { name: string; role: SwarmRole; brief: string }

const id = (swarmId: string): string => `/${encodeURIComponent(swarmId)}`;

export const swarmApi = {
  list: async (signal?: AbortSignal) => swarmsOf(await call("GET", "", undefined, signal)),
  create: async (input: { title: string; project: string }) => swarmOf(await call("POST", "", input)),
  get: async (swarmId: string, signal?: AbortSignal) => swarmOf(await call("GET", id(swarmId), undefined, signal)),
  close: async (swarmId: string) => swarmOf(await call("POST", `${id(swarmId)}/close`)),
  /** without bot_id the server makes a session bot for the member in the swarm's project */
  addMember: async (swarmId: string, member: NewMember) => swarmOf(await call("POST", `${id(swarmId)}/members`, member)),
  /** the member stays in the roster as stopped; its chat ends */
  removeMember: async (swarmId: string, name: string) => swarmOf(await call("DELETE", `${id(swarmId)}/members/${encodeURIComponent(name)}`)),
  board: async (swarmId: string, since: number, signal?: AbortSignal, limit = 500) =>
    boardOf(await call("GET", `${id(swarmId)}/board?${new URLSearchParams({ since: String(since), limit: String(limit) })}`, undefined, signal)),
  /** a post from the owner */
  post: async (swarmId: string, text: string) => (await call("POST", `${id(swarmId)}/board`, { text })).post as SwarmPost | undefined,
};
