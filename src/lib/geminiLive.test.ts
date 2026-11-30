import { describe, expect, it } from "bun:test";
import { liveSetup, pcm16Base64, pcm16Floats } from "./geminiLive.ts";

describe("geminiLive", () => {
  it("sets up a voice with exactly one tool, which only asks Claude", () => {
    const { setup } = liveSetup({ model: "models/m", instruction: "be brief" }) as { setup: { model: string; generationConfig: { responseModalities: string[] }; systemInstruction: { parts: { text: string }[] }; tools: { functionDeclarations: { name: string }[] }[] } };
    expect(setup.model).toBe("models/m");
    expect(setup.generationConfig.responseModalities).toEqual(["AUDIO"]);
    expect(setup.systemInstruction.parts[0]?.text).toBe("be brief");
    expect(setup.tools.flatMap((tool) => tool.functionDeclarations.map((declaration) => declaration.name))).toEqual(["ask_claude"]);
  });

  it("turns samples into little-endian 16-bit PCM and back", () => {
    const base64 = pcm16Base64(new Float32Array([0, 1, -1, 0.5, 2]));
    expect([...Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))]).toEqual([0, 0, 0xff, 0x7f, 0x01, 0x80, 0x00, 0x40, 0xff, 0x7f]);
    const back = pcm16Floats(base64);
    expect(back.length).toBe(5);
    expect(back[3]).toBeCloseTo(0.5, 3);
  });
});
