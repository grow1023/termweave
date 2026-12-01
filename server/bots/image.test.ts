import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { handleBotsRequest } from "./api.ts";
import type { BotRuntime } from "./runtime.ts";
import { BotStore } from "./store.ts";

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

function setup() {
  const root = mkdtempSync(join(tmpdir(), "tw-bot-image-"));
  roots.push(root);
  const store = new BotStore(join(root, "state"));
  const base = { agent: "claude" as const, repo: null, paused: false, paneId: null, createdAt: "2026-12-02T00:00:00.000Z" };
  store.addBot({ ...base, id: "s1", name: "Session", home: join(root, "session-home"), runtime: "session" });
  store.addBot({ ...base, id: "p1", name: "Pane", home: join(root, "pane-home") });
  // the image route reads only the store: no runtime method is called
  const post = (botId: string, body: unknown, readOnly = false): Promise<Response> => {
    const path = `/api/bots/${botId}/image`;
    return handleBotsRequest(new Request(`http://x${path}`, { method: "POST", body: JSON.stringify(body) }), path, {} as BotRuntime, store, readOnly);
  };
  return { root, post };
}

// a 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

describe("POST /api/bots/<id>/image", () => {
  it("stores a session bot's image in its home, where its Claude runs, and answers the path", async () => {
    const { root, post } = setup();
    const response = await post("s1", { content_type: "image/png", data_base64: PNG.toString("base64"), name: "portrait.png" });
    expect(response.status).toBe(200);
    const { path } = (await response.json()) as { path: string };
    expect(dirname(path)).toBe(join(root, "session-home", ".termweave"));
    expect(path.endsWith(".png")).toBe(true);
    expect(readFileSync(path).equals(PNG)).toBe(true);
  });

  it("keeps the size limit and refuses a bot that is not a session bot, and a watching device", async () => {
    const { post } = setup();
    const tooLarge = await post("s1", { content_type: "image/png", data_base64: "A".repeat(12 * 1024 * 1024) });
    expect(tooLarge.status).toBe(413);
    expect(((await tooLarge.json()) as { error: { code: string } }).error.code).toBe("image_too_large");
    expect((await post("p1", { content_type: "image/png", data_base64: PNG.toString("base64") })).status).toBe(400);
    expect((await post("nobody", { content_type: "image/png", data_base64: PNG.toString("base64") })).status).toBe(400);
    expect((await post("s1", { content_type: "image/png", data_base64: PNG.toString("base64") }, true)).status).toBe(403);
    expect((await post("s1", { content_type: 5, data_base64: PNG.toString("base64") })).status).toBe(400);
  });
});
