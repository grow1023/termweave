import { expect, it } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ALL_BOT_MASCOT_IDS, BOT_CUTE_MASCOT_IDS, BOT_MASCOT_IDS, botMascot, isBotAvatar, randomBotAvatar, type BotMascotId } from "./avatar.ts";

it("gives every bot one beast, and every beast has its picture", () => {
  expect(BOT_MASCOT_IDS.length).toBe(20);
  expect(botMascot({ id: "c6ce872e", avatar: "mascot:haetae" })).toBe("haetae");
  // a picture from the first mascot set, or none: the bot's id picks, and always the same one
  expect(botMascot({ id: "c6ce872e", avatar: "mascot:A1" })).toBe(botMascot({ id: "c6ce872e" }));
  expect(isBotAvatar("mascot:kraken")).toBe(true);
  expect(isBotAvatar("upload:x")).toBe(false);
  expect(isBotAvatar(randomBotAvatar(() => 0.999))).toBe(true);
  for (const id of ALL_BOT_MASCOT_IDS) expect(existsSync(join(import.meta.dir, "../../src/assets/bot-beasts", `${id}.webp`))).toBe(true);
});

it("lets a bot store a cute picture, once each", () => {
  expect(BOT_CUTE_MASCOT_IDS.length).toBe(10);
  expect(new Set(ALL_BOT_MASCOT_IDS).size).toBe(30);
  for (const id of BOT_CUTE_MASCOT_IDS) {
    expect(isBotAvatar(`mascot:${id}`)).toBe(true);
    expect(botMascot({ id: "c6ce872e", avatar: `mascot:${id}` })).toBe(id);
  }
});

it("keeps the face a bot without a stored picture had before the cute set", () => {
  // Recorded from the twenty-beast code: the id picks by hash modulo twenty, and must keep doing so.
  const before: Record<string, BotMascotId> = { c6ce872e: "cyclops", b1: "griffin", "bot-1": "cyclops", a: "thunderbird", "3f9d2c10": "manticore", "morning-digest": "thunderbird", "7e41aa09": "hydra", zz: "bulgasari", d0c5b0t: "jormungandr", "4b8e1f77": "haetae", q: "basilisk", "release-watch": "thunderbird" };
  for (const [id, beast] of Object.entries(before)) expect(botMascot({ id })).toBe(beast);
  const beasts: readonly string[] = BOT_MASCOT_IDS;
  for (let n = 0; n < 500; n++) {
    expect(beasts).toContain(botMascot({ id: `bot-${n.toString(36)}` }));
    expect(beasts).toContain(randomBotAvatar(() => n / 500).slice("mascot:".length));
  }
});
