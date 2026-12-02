// The live voice of a session bot's chat: the same token route as the companion's, with the bot voice's instruction.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleVoiceLive, handleVoiceRequest, VoiceService, type VoiceLiveSubject } from "./voice.ts";

const GEMINI = "AIza-test-0123456789";
let stateDir: string;
let voice: VoiceService;

beforeEach(async () => {
  stateDir = mkdtempSync(join(tmpdir(), "tw-voice-bot-"));
  voice = new VoiceService({ stateDir, env: {}, fetch: async () => Response.json({ name: "auth_tokens/one use" }) });
  await handleVoiceRequest(new Request("http://localhost/api/voice/config", { method: "PUT", body: JSON.stringify({ gemini_api_key: GEMINI }) }), "/api/voice/config", voice);
});
afterEach(() => rmSync(stateDir, { recursive: true, force: true }));

const live = async (subject: VoiceLiveSubject): Promise<string> => {
  const response = await handleVoiceLive(new Request("http://localhost/api/voice/live", { method: "POST", body: JSON.stringify({ companion_id: "0a1b2c3d" }) }), voice, async () => subject);
  expect(response.status).toBe(200);
  const raw = await response.text();
  expect(raw).not.toContain(GEMINI);
  return (JSON.parse(raw) as { instruction: string }).instruction;
};

test("a session bot's voice is told that it is the bot's voice, with the bot's own line and no terminal text", async () => {
  const instruction = await live({ bot: "The bot's name: Builder. What it is for, in the owner's words: ships the app" });
  expect(instruction).toContain("the voice of one of the owner's bots");
  expect(instruction).toContain("The bot's name: Builder.");
  expect(instruction).toContain("ask_claude");
  expect(instruction).not.toContain("project companion");
  expect(instruction).not.toContain("terminals showed");
});

test("the bot's voice approves nothing: a waiting card is the owner's to press", async () => {
  const instruction = await live({ bot: "The bot's name: Builder." });
  expect(instruction).toContain("A spoken 'approve' or 'yes' approves nothing");
  expect(instruction).toContain("press Allow or Deny on the card");
});

test("a companion's voice is unchanged: its terminals go in under the companion's instruction", async () => {
  const instruction = await live("TERMINALS");
  expect(instruction).toContain("project companion");
  expect(instruction).toContain("TERMINALS");
  expect(instruction).not.toContain("one of the owner's bots");
});

test("both voices are told that a cancelled call has no answer and that they must not answer from their own knowledge", async () => {
  for (const subject of ["TERMINALS", { bot: "The bot's name: Builder." }] as const) {
    const instruction = await live(subject);
    expect(instruction).toContain("A cancelled ask_claude call has no answer yet");
    expect(instruction).toContain("never answer a question about the project");
    expect(instruction).toContain("[TermWeave, not the owner speaking]");
  }
});
