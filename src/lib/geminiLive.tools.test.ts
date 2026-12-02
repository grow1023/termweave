// The voice's tool calls against a stand-in for the Live API's side: what the client sends back, and when.
import { expect, test } from "bun:test";
import { liveTools } from "./geminiLive.ts";

type Sent = { toolResponse?: { functionResponses: { id: string; name: string; response: { result: string } }[] }; clientContent?: { turns: { role: string; parts: { text: string }[] }[]; turnComplete: boolean } };
function standIn(signal = new AbortController().signal) {
  const sent: Sent[] = [];
  let settle: { resolve: (answer: string) => void; reject: (error: Error) => void } | null = null;
  const asked: string[] = [];
  const handle = liveTools((message) => { sent.push(message as Sent); }, (question) => {
    asked.push(question);
    return new Promise<string>((resolve, reject) => { settle = { resolve, reject }; });
  }, signal);
  const flush = async (): Promise<void> => { for (let i = 0; i < 3; i++) await Promise.resolve(); };
  return { sent, asked, handle, answer: async (text: string) => { settle!.resolve(text); await flush(); }, fail: async () => { settle!.reject(new Error("down")); await flush(); } };
}
const call = (id: string, question: string) => ({ toolCall: { functionCalls: [{ id, name: "ask_claude", args: { question } }] } });

test("an answer to a live call goes back as that call's response", async () => {
  const live = standIn();
  live.handle(call("c1", "README 첫 줄"));
  await live.answer("첫 줄은 # demo 입니다.");
  expect(live.asked).toEqual(["README 첫 줄"]);
  expect(live.sent).toEqual([{ toolResponse: { functionResponses: [{ id: "c1", name: "ask_claude", response: { result: "첫 줄은 # demo 입니다.", scheduling: "WHEN_IDLE" } }] } }] as unknown as Sent[]);
});

test("the voice cancels its call, then Claude answers: the answer is not dropped, it goes as a new turn that names the question", async () => {
  const live = standIn();
  live.handle(call("c1", "README 첫 줄"));
  // 28 ms later in the real API: the owner's sentence went on
  live.handle({ toolCallCancellation: { ids: ["c1"] } });
  expect(live.sent).toEqual([]);
  await live.answer("첫 줄은 # demo 입니다.");
  expect(live.sent).toHaveLength(1);
  // a cancelled call takes no response
  expect(live.sent[0]!.toolResponse).toBeUndefined();
  const turn = live.sent[0]!.clientContent!;
  expect(turn.turnComplete).toBe(true);
  expect(turn.turns[0]!.role).toBe("user");
  const text = turn.turns[0]!.parts[0]!.text;
  expect(text).toContain("Claude's answer: 첫 줄은 # demo 입니다.");
  expect(text).toContain("README 첫 줄");
  expect(text).toContain("not the owner speaking");
  expect(text).toContain("Add no fact");
});

test("a cancelled call that Claude could not take: the voice is told that no answer exists and not to guess", async () => {
  const live = standIn();
  live.handle(call("c1", "README 첫 줄"));
  live.handle({ toolCallCancellation: { ids: ["c1"] } });
  await live.fail();
  const text = live.sent[0]!.clientContent!.turns[0]!.parts[0]!.text;
  expect(text).toContain("No answer exists");
  expect(text).toContain("do not guess");
});

test("another call's cancellation does not touch this one, and nothing is sent after the conversation ended", async () => {
  const live = standIn();
  live.handle(call("c2", "두 번째"));
  live.handle({ toolCallCancellation: { ids: ["c1"] } });
  await live.answer("답");
  expect(live.sent[0]!.toolResponse!.functionResponses[0]!.id).toBe("c2");
  const abort = new AbortController();
  const over = standIn(abort.signal);
  over.handle(call("c3", "끝난 뒤"));
  abort.abort();
  await over.answer("늦은 답");
  expect(over.sent).toEqual([]);
});
