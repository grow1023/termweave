import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { maskSecrets } from "../shared/companion.ts";
import { projectBrief } from "./project-brief.ts";

// every value here is made up for the test
const PLANTED = [
  ["OPENAI_API_KEY=sk-proj-" + "a".repeat(40), "sk-proj-"],
  ["Token: ghp_" + "abcdefghijklmnopqrstuvwxyz0123456789", "ghp_"],
  ["Authorization: Bearer " + "abcdefghijklmnopqrstuvwxyz012345", "Bearer abc"],
  ["password = hunter2secret", "hunter2"],
  ["GOOGLE_KEY=AIzaSyA-" + "a".repeat(31), "AIzaSy"],
  ["just a key in prose AIzaSyB-" + "b".repeat(31) + " here", "AIzaSy"],
  ["DB_PASSWORD=correcthorsebattery", "correcthorse"],
  ["client-secret: 0123456789abcdef", "0123456789abcdef"],
  ["-----BEGIN RSA " + "PRIVATE KEY-----", "PRIVATE KEY"],
] as const;

test("the project brief drops every line that holds a credential, and lists no credential file", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tw-brief-secret-"));
  try {
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "README.md"), ["# Demo shop", "A small shop.", ...PLANTED.map(([line]) => line), "Safe last line."].join("\n"));
    for (const name of [".env", ".env.local", "server.pem", "id.key", "app.ts"]) writeFileSync(join(dir, name), "");
    const brief = await projectBrief(dir);
    for (const [, mark] of PLANTED) expect(brief).not.toContain(mark);
    for (const name of [".env", "server.pem", "id.key"]) expect(brief).not.toContain(name);
    // the rest of the README stays
    expect(brief).toContain("# Demo shop");
    expect(brief).toContain("Safe last line.");
    expect(brief).toContain("app.ts");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ordinary words that hold `key` are not masked", () => {
  for (const line of ["Press the key combination Mod+Shift+Y", "keyboard: us-international", "the monkey: a mascot", "key points: three ideas"]) {
    expect(maskSecrets(line)).toBe(line);
  }
});
