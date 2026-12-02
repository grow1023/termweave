// The tutor's memory of spoken lessons: written by the server at the end of a conversation, read at the next
// start (the live voice and the text tutor), capped, cleared by the owner, and kept apart per project.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Companions, handleCompanionRequest } from "./companion.ts";
import { LESSON_CONTEXT_CHARS, LESSON_MAX_ENTRIES, LessonMemory, parseLessonNote } from "./lesson-memory.ts";

let dir: string;
let companions: Companions;
const NOTE = "topic: 빌드와 테스트의 차이\nunderstood: 빌드는 묶는 일이라는 것\nunclear: 테스트가 언제 도는지\nnext: package.json의 scripts 읽기";
const SAID = "owner: 빌드가 뭔지 설명해 줘\ntutor: 빌드는 소스 파일들을 실행할 수 있는 묶음으로 만드는 일이에요. 테스트와는 어떻게 다를 것 같으세요?\nowner: 테스트도 묶는 거 아닌가요";

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "tw-lessons-")));
  for (const name of ["app", "other"]) mkdirSync(join(dir, name, ".git"), { recursive: true });
  writeFileSync(join(dir, "app", "README.md"), "# App\nA small shop.\n");
  companions = new Companions({
    stateDir: join(dir, "state"), env: async () => ({ PATH: "/usr/bin" }),
    panes: async () => [
      { pane_id: "w1:p1", label: "api", cwd: join(dir, "app"), agent: "claude", number: 3 },
      { pane_id: "w2:p1", label: "other", cwd: join(dir, "other"), agent: null, number: 5 },
    ],
    readScreen: async () => "", conversation: async () => [], note: async () => "", changed: () => {},
    sendText: async () => {}, openTerminal: async () => "new", appendNote: async () => {},
    now: () => new Date("2026-12-02T10:00:00Z"),
  });
});
afterEach(async () => { await companions.closeAll(); rmSync(dir, { recursive: true, force: true }); });

const call = (method: string, path: string, body?: unknown, readOnly = false) =>
  handleCompanionRequest(new Request(`http://local${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), new URL(`http://local${path}`), companions, readOnly);
const view = async (pane: string): Promise<string> => ((await (await call("POST", "/api/companion/view", { pane_id: pane }))!.json()) as { id: string }).id;

test("a lesson that ended is noted by the server, and the next conversation starts with it: the live voice and the text tutor", async () => {
  const id = await view("w1:p1");
  let asked = "";
  const entry = await companions.noteLesson(id, SAID, async (request) => { asked = request; return NOTE; });
  expect(entry).toEqual({ at: "2026-12-02T10:00:00.000Z", topic: "빌드와 테스트의 차이", understood: "빌드는 묶는 일이라는 것", unclear: "테스트가 언제 도는지", next: "package.json의 scripts 읽기" });
  // Claude is asked for text only, with the conversation; the file is the server's
  expect(asked).toContain("[TermWeave lesson note, not the owner speaking]");
  expect(asked).toContain("Use no tool");
  expect(asked).toContain("테스트도 묶는 거 아닌가요");
  // in the server's state folder, not in the project
  expect(readdirSync(join(dir, "state", "companion", "lessons"))).toEqual([`${id}.json`]);
  expect(existsSync(join(dir, "app", ".termweave"))).toBe(false);
  for (const context of [await companions.liveContext(id), await companions.context(id)]) {
    expect(context).toContain("earlier spoken lessons in this project");
    expect(context).toContain('taught "빌드와 테스트의 차이"');
    expect(context).toContain("Still unclear: 테스트가 언제 도는지");
    expect(context).toContain("Suggested next: package.json의 scripts 읽기");
  }
  const listed = await (await call("GET", `/api/bots/${id}/lessons`))!.json() as { entries: { topic: string }[] };
  expect(listed.entries.map((each) => each.topic)).toEqual(["빌드와 테스트의 차이"]);
});

test("another project's companion knows nothing of it", async () => {
  const id = await view("w1:p1");
  const other = await view("w2:p1");
  expect(other).not.toBe(id);
  await companions.noteLesson(id, SAID, async () => NOTE);
  expect(companions.lessons(other).entries).toEqual([]);
  expect(await companions.liveContext(other)).not.toContain("earlier spoken lessons");
});

test("the owner clears the notes; a watching device can neither read nor clear them", async () => {
  const id = await view("w1:p1");
  await companions.noteLesson(id, SAID, async () => NOTE);
  expect((await call("DELETE", `/api/bots/${id}/lessons`, undefined, true))?.status).toBe(403);
  expect(companions.lessons(id).entries).toHaveLength(1);
  expect((await call("DELETE", `/api/bots/${id}/lessons`))?.status).toBe(200);
  expect(companions.lessons(id).entries).toEqual([]);
  expect(await companions.context(id)).not.toContain("earlier spoken lessons");
  expect((await call("PUT", `/api/bots/${id}/lessons`))?.status).toBe(405);
});

test("nothing is noted for small talk, a short conversation, a failed ask, or an answer with no topic; none of them throws", async () => {
  const id = await view("w1:p1");
  let asks = 0;
  expect(await companions.noteLesson(id, "owner: 안녕", async () => { asks += 1; return NOTE; })).toBeNull();
  expect(asks).toBe(0);
  expect(await companions.noteLesson(id, SAID, async () => "topic: none")).toBeNull();
  expect(await companions.noteLesson(id, SAID, async () => null)).toBeNull();
  expect(await companions.noteLesson(id, SAID, async () => { throw new Error("claude is gone"); })).toBeNull();
  expect(await companions.noteLesson("companion-00000000", SAID, async () => NOTE)).toBeNull();
  expect(companions.lessons(id).entries).toEqual([]);
});

test("the file keeps the newest 50 entries, the context the newest that fit in 2 KB, and a credential is masked", () => {
  const memory = new LessonMemory(join(dir, "m"));
  for (let n = 1; n <= LESSON_MAX_ENTRIES + 5; n++) memory.add("companion-0a1b2c3d", { topic: `topic ${n}`, understood: "x".repeat(120), unclear: "", next: "" }, new Date(Date.UTC(2026, 0, 1, 0, n)));
  const entries = memory.entries("companion-0a1b2c3d");
  expect(entries).toHaveLength(LESSON_MAX_ENTRIES);
  expect(entries[0]!.topic).toBe("topic 6");
  const context = memory.context("companion-0a1b2c3d");
  expect(context.length).toBeLessThanOrEqual(LESSON_CONTEXT_CHARS + 100);
  expect(context.indexOf("topic 55")).toBeLessThan(context.indexOf("topic 54"));
  expect(context).not.toContain('"topic 6"');
  const stored = memory.add("companion-0a1b2c3d", { topic: `the key ${"sk"}-abcdefghijklmnopqrstuv`, understood: "", unclear: "", next: "" }, new Date());
  expect(stored!.topic).toBe("the key [masked]");
  expect(() => memory.entries("../escape")).not.toThrow();
  expect(() => memory.add("../escape", { topic: "t", understood: "", unclear: "", next: "" }, new Date())).toThrow();
});

test("the note is read from Claude's four lines, with or without Markdown marks", () => {
  expect(parseLessonNote("**topic:** A\n- understood: B\nunclear: none\nnext: C")).toEqual({ topic: "A", understood: "B", unclear: "", next: "C" });
  expect(parseLessonNote("I could not tell.")).toBeNull();
  expect(parseLessonNote("topic: 없음")).toBeNull();
});
