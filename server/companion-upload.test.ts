// A file the owner attaches in a companion's chat. The companion still only reads: the file goes into the
// folder its Claude runs in, and no tool or permission is added (the owner's rule: every action is a card).
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Companions, handleCompanionRequest } from "./companion.ts";

let dir: string;
let companions: Companions;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "tw-companion-upload-")));
  mkdirSync(join(dir, "app", ".git"), { recursive: true });
  companions = new Companions({
    stateDir: join(dir, "state"), env: async () => ({ PATH: "/usr/bin" }),
    panes: async () => [{ pane_id: "w1:p1", label: "api", cwd: join(dir, "app"), agent: "claude", number: 3 }],
    readScreen: async () => "", conversation: async () => [], note: async () => "", changed: () => {},
    sendText: async () => {}, openTerminal: async () => "new", appendNote: async () => {},
  });
});
afterEach(async () => { await companions.closeAll(); rmSync(dir, { recursive: true, force: true }); });

const call = (method: string, path: string, body?: unknown, readOnly = false) =>
  handleCompanionRequest(new Request(`http://local${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), new URL(`http://local${path}`), companions, readOnly);
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

test("an attached picture and an attached file land in the companion's own folder", async () => {
  const view = await (await call("POST", "/api/companion/view", { pane_id: "w1:p1" }))!.json() as { id: string };
  const folder = join(dir, "state", "companion", "homes", view.id, ".termweave");
  expect(companions.uploadDir(view.id)).toBe(folder);
  const saved = await call("POST", `/api/bots/${view.id}/image`, { content_type: "image/png", data_base64: PNG });
  expect(saved?.status).toBe(200);
  const picture = (await saved!.json() as { path: string }).path;
  expect(picture.startsWith(join(folder, "paste-"))).toBe(true);
  expect(existsSync(picture)).toBe(true);
  const note = await call("POST", `/api/bots/${view.id}/image`, { content_type: "text/plain", data_base64: Buffer.from("The harbor code is LANTERN-58.").toString("base64"), name: "note.txt" });
  const text = (await note!.json() as { path: string }).path;
  expect(text.startsWith(join(folder, "note-")) && text.endsWith(".txt")).toBe(true);
  expect(readFileSync(text, "utf8")).toBe("The harbor code is LANTERN-58.");
  // not the project: an upload never writes into the owner's repository
  expect(existsSync(join(dir, "app", ".termweave"))).toBe(false);
});

test("an upload is refused for a watching device, an unknown companion, a wrong field, an empty file and a file over 8 MB", async () => {
  const view = await (await call("POST", "/api/companion/view", { pane_id: "w1:p1" }))!.json() as { id: string };
  const path = `/api/bots/${view.id}/image`;
  expect((await call("POST", path, { content_type: "image/png", data_base64: PNG }, true))?.status).toBe(403);
  expect((await call("POST", "/api/bots/companion-00000000/image", { content_type: "image/png", data_base64: PNG }))?.status).toBe(400);
  expect((await call("POST", path, { content_type: 1, data_base64: PNG }))?.status).toBe(400);
  expect((await call("POST", path, { content_type: "image/png", data_base64: "" }))?.status).toBe(400);
  expect((await call("GET", path))?.status).toBe(405);
  const big = await call("POST", path, { content_type: "image/png", data_base64: "A".repeat(12 * 1024 * 1024) });
  expect(big?.status).toBe(413);
  expect((await big!.json() as { error: { code: string } }).error.code).toBe("image_too_large");
  expect(existsSync(companions.uploadDir(view.id))).toBe(false);
});
