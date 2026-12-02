/**
 * A short brief of a project for the companion's live voice: its name, the head of its README, its top-level
 * names and its last commit subjects. The voice answers "what is this project" from it at once; anything about a
 * file's content still goes to Claude. It leaves this PC (to the voice provider), as the terminal text does, so it
 * carries no file content but the README head, and a line that looks like a credential is dropped whole.
 */
import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { maskSecrets } from "../shared/companion.ts";

export const BRIEF_MAX_CHARS = 6_000;
const README_LINES = 40;
const README_CHARS = 3_500;
const LINE_CHARS = 200;
const NAMES = 60;
const COMMITS = 10;
/** folders that say nothing about the project, and files that hold credentials */
const SKIPPED = /^(?:\.git|node_modules|\.DS_Store|\.env(?:\..*)?|.*\.(?:pem|key|p12|pfx))$/i;

/** Lines safe to send: a line where a credential was found is dropped, not masked. */
const safeLines = (text: string): string[] =>
  text.split(/\r?\n/).filter((line) => !maskSecrets(line).includes("[masked]")).map((line) => line.slice(0, LINE_CHARS));

async function readmeHead(folder: string, names: readonly string[]): Promise<string | null> {
  const name = names.find((entry) => /^readme(?:\.(?:md|markdown|txt|rst))?$/i.test(entry));
  if (name === undefined) return null;
  try {
    const head = (await readFile(join(folder, name), "utf8")).slice(0, README_CHARS * 2);
    return safeLines(head).slice(0, README_LINES).join("\n").slice(0, README_CHARS).trim() || null;
  } catch { return null; }
}

const commitSubjects = (folder: string): Promise<string[]> => new Promise((resolve) => {
  execFile("git", ["-C", folder, "log", `-${COMMITS}`, "--format=%s"], { timeout: 2_000, maxBuffer: 64 * 1024 }, (error, stdout) => {
    resolve(error ? [] : safeLines(stdout).filter((line) => line.trim() !== "").slice(0, COMMITS));
  });
});

/** The brief, at most BRIEF_MAX_CHARS; what cannot be read is left out. */
export async function projectBrief(folder: string): Promise<string> {
  let entries: { name: string; dir: boolean }[] = [];
  try {
    entries = (await readdir(folder, { withFileTypes: true }))
      .filter((entry) => !SKIPPED.test(entry.name))
      .map((entry) => ({ name: entry.name, dir: entry.isDirectory() }))
      .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  } catch { /* the folder is gone: the name alone */ }
  const [readme, commits] = await Promise.all([readmeHead(folder, entries.map((entry) => entry.name)), commitSubjects(folder)]);
  const parts = [`--- project brief (read by TermWeave when this conversation started) ---\nproject name: ${basename(folder) || "project"}`];
  if (entries.length > 0) {
    const shown = entries.slice(0, NAMES).map((entry) => `${entry.name.slice(0, 80)}${entry.dir ? "/" : ""}`);
    parts.push(`top-level folders and files${entries.length > NAMES ? ` (first ${NAMES} of ${entries.length})` : ""}: ${shown.join(", ")}`);
  }
  if (commits.length > 0) parts.push(`last commits, newest first:\n${commits.map((subject) => `- ${subject}`).join("\n")}`);
  if (readme !== null) parts.push(`README, its first lines:\n${readme}`);
  return parts.join("\n\n").slice(0, BRIEF_MAX_CHARS);
}
