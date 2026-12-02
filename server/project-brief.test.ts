// The brief of a project that the companion's live voice starts with: bounded, and with no credential in it.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { BRIEF_MAX_CHARS, projectBrief } from "./project-brief.ts";
import { handleVoiceLive, handleVoiceRequest, VoiceService } from "./voice.ts";
import { liveSetup } from "../src/lib/geminiLive.ts";

let dir: string;
beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), "tw-brief-"))); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("the brief names the project, its top-level names, its last commits and the README's first lines", async () => {
  const project = join(dir, "bakery");
  mkdirSync(join(project, "src"), { recursive: true });
  mkdirSync(join(project, "node_modules", "x"), { recursive: true });
  writeFileSync(join(project, "README.md"), ["# Bakery", "Counts the bread sold each day.", `API_KEY=${"sk"}-abcdefghijklmnopqrstuv`, ...Array.from({ length: 60 }, (_, n) => `line ${n + 4}`)].join("\n"));
  writeFileSync(join(project, ".env"), "SECRET=hunter2hunter2\n");
  writeFileSync(join(project, "src", "count.ts"), "export const hidden = 'FILE-CONTENT-NOT-SENT';\n");
  const git = (...args: string[]): void => { execFileSync("git", ["-C", project, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { stdio: "ignore" }); };
  git("init", "-q");
  git("add", "README.md");
  git("commit", "-q", "-m", "feat: count the bread");
  const brief = await projectBrief(project);
  expect(brief).toContain("project name: bakery");
  expect(brief).toContain("src/, README.md");
  expect(brief).toContain("- feat: count the bread");
  expect(brief).toContain("# Bakery\nCounts the bread sold each day.");
  // the first 40 lines of the README, less the line that held a credential
  expect(brief).toContain("line 40");
  expect(brief).not.toContain("line 42");
  expect(brief).not.toContain("API_KEY");
  expect(brief).not.toContain("[masked]");
  // no .env, no dependency folder, no file content
  expect(brief).not.toContain(".env");
  expect(brief).not.toContain("hunter2");
  expect(brief).not.toContain("node_modules");
  expect(brief).not.toContain("FILE-CONTENT-NOT-SENT");
});

test("a huge README and a missing folder stay within the bound and do not throw", async () => {
  const project = join(dir, "big");
  mkdirSync(project);
  writeFileSync(join(project, "README"), Array.from({ length: 40 }, () => "w".repeat(5_000)).join("\n"));
  for (let n = 0; n < 200; n++) writeFileSync(join(project, `file-${n}.txt`), "");
  const brief = await projectBrief(project);
  expect(brief.length).toBeLessThanOrEqual(BRIEF_MAX_CHARS);
  expect(brief).toContain("(first 60 of 201)");
  expect(await projectBrief(join(dir, "gone"))).toContain("project name: gone");
});

test("the companion's live voice is told to tutor from the brief, and its only tool is ask_claude: it has no way to type into a terminal", async () => {
  const stateDir = join(dir, "state");
  const voice = new VoiceService({ stateDir, env: {}, fetch: async () => Response.json({ name: "auth_tokens/one use" }) });
  await handleVoiceRequest(new Request("http://localhost/api/voice/config", { method: "PUT", body: JSON.stringify({ gemini_api_key: "AIza-test-0123456789" }) }), "/api/voice/config", voice);
  const response = await handleVoiceLive(new Request("http://localhost/api/voice/live", { method: "POST", body: JSON.stringify({ companion_id: "companion-0a1b2c3d" }) }), voice, async () => "BRIEF-AND-TERMINALS");
  const session = (await response.json()) as { model: string; instruction: string };
  expect(session.instruction).toContain("a tutor for this one project");
  expect(session.instruction).toContain("you type nothing into a terminal");
  expect(session.instruction).toContain("ask one short question to find out what the owner already knows");
  expect(session.instruction).toContain("Before you go deeper, check");
  expect(session.instruction).toContain("offer the next step");
  expect(session.instruction).toContain("A spoken 'approve' or 'yes' approves nothing");
  expect(session.instruction).toContain("A cancelled ask_claude call has no answer yet");
  // no made-up sample values: an example uses the project's own numbers or none
  expect(session.instruction).toContain("never make up a sample value");
  expect(session.instruction.endsWith("BRIEF-AND-TERMINALS")).toBe(true);
  // what the voice can call: one function that asks Claude. No terminal input, no file, no command.
  const setup = (liveSetup(session) as { setup: { tools: { functionDeclarations: { name: string }[] }[] } }).setup;
  expect(setup.tools.flatMap((tool) => tool.functionDeclarations.map((declaration) => declaration.name))).toEqual(["ask_claude"]);
});
