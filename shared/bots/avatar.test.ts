import { expect, it } from "bun:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ALL_BOT_MASCOT_IDS, BOT_CUTE_MASCOT_IDS, BOT_EXPLORER_MASCOT_IDS, BOT_MASCOT_GROUPS, BOT_MASCOT_IDS, BOT_MONSTER_MASCOT_IDS, BOT_ROBOT_MASCOT_IDS, botMascot, isBotAvatar, randomBotAvatar, type BotMascotId } from "./avatar.ts";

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
  expect(new Set([...BOT_MASCOT_IDS, ...BOT_CUTE_MASCOT_IDS]).size).toBe(30);
  expect(new Set(ALL_BOT_MASCOT_IDS).size).toBe(ALL_BOT_MASCOT_IDS.length);
  for (const id of BOT_CUTE_MASCOT_IDS) {
    expect(isBotAvatar(`mascot:${id}`)).toBe(true);
    expect(botMascot({ id: "c6ce872e", avatar: `mascot:${id}` })).toBe(id);
  }
});

it("lets a bot store a robot, explorer or monster picture, each set eight, every id once", () => {
  const sets = [BOT_ROBOT_MASCOT_IDS, BOT_EXPLORER_MASCOT_IDS, BOT_MONSTER_MASCOT_IDS];
  for (const set of sets) expect(set.length).toBe(8);
  expect(ALL_BOT_MASCOT_IDS.length).toBe(54);
  expect(new Set(ALL_BOT_MASCOT_IDS).size).toBe(54);
  // the stored form stays `mascot:<id>`, and the twenty beasts keep their places at the front
  expect(ALL_BOT_MASCOT_IDS.slice(0, 20)).toEqual([...BOT_MASCOT_IDS]);
  for (const id of sets.flat()) {
    expect(isBotAvatar(`mascot:${id}`)).toBe(true);
    expect(botMascot({ id: "c6ce872e", avatar: `mascot:${id}` })).toBe(id);
    const file = join(import.meta.dir, "../../src/assets/bot-beasts", `${id}.webp`);
    expect(statSync(file).size).toBeLessThan(20 * 1024);
    // a WebP of 256 x 256: RIFF....WEBP, then the VP8 / VP8L / VP8X header carries the size
    expect(webpSize(readFileSync(file))).toEqual({ width: 256, height: 256 });
  }
});

it("puts every picture in exactly one picker row, the beasts first", () => {
  expect(BOT_MASCOT_GROUPS.map((group) => group.key)).toEqual(["beasts", "cute", "robots", "explorers", "monsters"]);
  expect(BOT_MASCOT_GROUPS[0]!.ids).toEqual(BOT_MASCOT_IDS);
  expect(BOT_MASCOT_GROUPS.flatMap((group) => group.ids).sort()).toEqual([...ALL_BOT_MASCOT_IDS].sort());
});

function webpSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") return null;
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8X") return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
  if (chunk === "VP8 ") return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  if (chunk === "VP8L") {
    const bits = bytes.readUInt32LE(21);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
  }
  return null;
}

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
