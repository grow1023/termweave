/**
 * What the companion's tutor remembers of earlier spoken lessons, one file per companion (so per project), in the
 * server's own state folder: never in the project, never in the repo. The server writes it; the companion has no
 * tool that writes (the owner's constraint). The owner sees the entries in the companion window and can clear them.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { maskSecrets } from "../shared/companion.ts";
import type { LessonEntry } from "../shared/companion.ts";

export const LESSON_MAX_ENTRIES = 50;
/** what goes into an instruction or a context block: the newest entries that fit */
export const LESSON_CONTEXT_CHARS = 2_000;
const FIELD_CHARS = 300;

const clean = (value: unknown): string => (typeof value === "string" ? maskSecrets(value).replace(/\s+/g, " ").trim().slice(0, FIELD_CHARS) : "");

export class LessonMemory {
  constructor(private readonly dir: string) {}

  private file(id: string): string {
    if (!/^[A-Za-z0-9-]{1,60}$/.test(id)) throw new Error("invalid companion id");
    return join(this.dir, `${id}.json`);
  }

  /** Oldest first, as stored. A file that cannot be read is no memory, not an error. */
  entries(id: string): LessonEntry[] {
    try {
      const raw: unknown = JSON.parse(readFileSync(this.file(id), "utf8"));
      if (!Array.isArray(raw)) return [];
      return raw.flatMap((entry): LessonEntry[] => {
        const each = entry as Partial<LessonEntry> | null;
        const topic = clean(each?.topic);
        return topic === "" || typeof each?.at !== "string" ? [] : [{ at: each.at.slice(0, 40), topic, understood: clean(each.understood), unclear: clean(each.unclear), next: clean(each.next) }];
      });
    } catch { return []; }
  }

  /** Adds one entry; past the cap the oldest go. Returns the stored entry, or null when it has no topic. */
  add(id: string, entry: Omit<LessonEntry, "at">, at: Date): LessonEntry | null {
    const stored: LessonEntry = { at: at.toISOString(), topic: clean(entry.topic), understood: clean(entry.understood), unclear: clean(entry.unclear), next: clean(entry.next) };
    if (stored.topic === "") return null;
    const next = [...this.entries(id), stored].slice(-LESSON_MAX_ENTRIES);
    mkdirSync(this.dir, { recursive: true });
    const file = this.file(id);
    writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
    return stored;
  }

  clear(id: string): void {
    const file = this.file(id);
    if (existsSync(file)) rmSync(file);
  }

  /** The newest entries first, as text for the tutor; "" when there is none. */
  context(id: string): string {
    const lines: string[] = [];
    let size = 0;
    for (const entry of [...this.entries(id)].reverse()) {
      const line = `- ${entry.at.slice(0, 10)}: taught "${entry.topic}".${entry.understood ? ` Understood: ${entry.understood}.` : ""}${entry.unclear ? ` Still unclear: ${entry.unclear}.` : ""}${entry.next ? ` Suggested next: ${entry.next}.` : ""}`;
      if (size + line.length > LESSON_CONTEXT_CHARS) break;
      lines.push(line);
      size += line.length + 1;
    }
    return lines.length === 0 ? "" : `--- earlier spoken lessons in this project, newest first (TermWeave's notes) ---\n${lines.join("\n")}`;
  }
}

/** The four lines the companion's Claude is asked for, read from its answer. null: it named no topic. */
export function parseLessonNote(answer: string): Omit<LessonEntry, "at"> | null {
  const field = (name: string): string => clean(new RegExp(`^[\\s*-]*${name}\\**\\s*[:：][\\s*]*(.+)$`, "im").exec(answer)?.[1]?.replace(/\*+$/, ""));
  const none = (value: string): string => (/^(?:none|nothing|n\/a|없음|-)\.?$/i.test(value) ? "" : value);
  const topic = none(field("topic"));
  return topic === "" ? null : { topic, understood: none(field("understood")), unclear: none(field("unclear")), next: none(field("next")) };
}

export const LESSON_NOTE_REQUEST = [
  "[TermWeave lesson note, not the owner speaking] A spoken lesson with the owner just ended. Below is what was said, as speech recognition wrote it (it mishears words). TermWeave keeps a short note of each lesson so that the next one can continue from it.",
  "Answer with exactly these four lines and nothing else, each in the owner's language, each one short sentence, with no Markdown:",
  "topic: what was taught\nunderstood: what the owner showed they understood\nunclear: what stayed unclear or wrong at the end, or none\nnext: the one step to take next time",
  "If nothing was taught (small talk, or the conversation ended at once), answer with the single line: topic: none",
  "Use no tool for this. Propose no action.",
].join("\n\n");
