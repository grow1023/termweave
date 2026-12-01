// A bot's picture: one of twenty beasts of myth, drawn as ink on old parchment, one of ten cute baby
// creatures of myth, or one of three bold flat sets of eight: little robots, animal explorers and
// friendly monsters (src/assets/bot-beasts).
// The `mascot:<id>` form and the pick-by-id fallback follow stablyai/orca (MIT, Copyright (c) 2026
// Lovecast Inc.), src/shared/bot-avatar.ts; the pictures are TermWeave's own.

/**
 * The first set, the beasts of myth. Frozen: a bot without a stored picture is given one of these by its
 * id (hash modulo this length), so adding to this list would change existing bots' faces.
 */
export const BOT_MASCOT_IDS = ["haetae", "dragon", "phoenix", "kumiho", "bulgasari", "qilin", "kraken", "griffin", "hydra", "cerberus", "minotaur", "chimera", "pegasus", "basilisk", "sphinx", "fenrir", "jormungandr", "thunderbird", "manticore", "cyclops"] as const;
/** The second set, cute baby creatures of myth: chosen in the picker only, never picked by a bot's id. */
export const BOT_CUTE_MASCOT_IDS = ["dokkaebi", "unicorn", "yeti", "merling", "tanuki", "kappa", "jackalope", "selkie", "cockatrice", "baku"] as const;
/** Three sets in one bold flat style, chosen in the picker only, never picked by a bot's id. */
export const BOT_ROBOT_MASCOT_IDS = ["rivet", "gear", "dynamo", "piston", "gauge", "bulb", "screen", "magnet"] as const;
export const BOT_EXPLORER_MASCOT_IDS = ["astrocat", "diverotter", "pilotowl", "climbergoat", "captainwalrus", "rangerhippo", "arcticpenguin", "cavemole"] as const;
export const BOT_MONSTER_MASCOT_IDS = ["slime", "fuzzy", "bigmouth", "trieye", "potato", "moss", "cloud", "rock"] as const;
/** Every picture a bot can store as `mascot:<id>`; ids are never renamed, since bots store them. */
export const ALL_BOT_MASCOT_IDS = [...BOT_MASCOT_IDS, ...BOT_CUTE_MASCOT_IDS, ...BOT_ROBOT_MASCOT_IDS, ...BOT_EXPLORER_MASCOT_IDS, ...BOT_MONSTER_MASCOT_IDS] as const;
export type BotMascotId = (typeof ALL_BOT_MASCOT_IDS)[number];

export type BotMascotGroupKey = "beasts" | "cute" | "robots" | "explorers" | "monsters";
/** The picker's rows, in order: one titled row per set, every picture in exactly one row. */
export const BOT_MASCOT_GROUPS: readonly { key: BotMascotGroupKey; ids: readonly BotMascotId[] }[] = [
  { key: "beasts", ids: BOT_MASCOT_IDS },
  { key: "cute", ids: BOT_CUTE_MASCOT_IDS },
  { key: "robots", ids: BOT_ROBOT_MASCOT_IDS },
  { key: "explorers", ids: BOT_EXPLORER_MASCOT_IDS },
  { key: "monsters", ids: BOT_MONSTER_MASCOT_IDS },
];

const MASCOT = /^mascot:(.+)$/;

export function isBotAvatar(value: unknown): value is string {
  const id = typeof value === "string" ? MASCOT.exec(value)?.[1] : undefined;
  return id !== undefined && ALL_BOT_MASCOT_IDS.some((known) => known === id);
}

/** A bot's picture: the one it stores, else a beast picked by its id, so a bot without a stored picture keeps one face. */
export function botMascot(bot: { id: string; avatar?: string | null }): BotMascotId {
  if (isBotAvatar(bot.avatar)) return bot.avatar.slice("mascot:".length) as BotMascotId;
  let hash = 0;
  for (const char of bot.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return BOT_MASCOT_IDS[hash % BOT_MASCOT_IDS.length]!;
}

/** A new bot's starting picture: a beast of myth, as before the cute set. */
export function randomBotAvatar(random = Math.random): string {
  return `mascot:${BOT_MASCOT_IDS[Math.min(BOT_MASCOT_IDS.length - 1, Math.floor(random() * BOT_MASCOT_IDS.length))]}`;
}
