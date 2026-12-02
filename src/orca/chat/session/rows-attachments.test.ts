import { expect, test } from "bun:test";
import type { JournalRow } from "../../../../shared/bots/chat.ts";
import { rowsToMessages } from "./rows-to-messages.ts";

const HOME = "/home/u/.termweave/bots/b-1/.termweave"; // leakscan:allow: test fixture
const row = (text: string): JournalRow => ({ itemId: "user:u1", revision: 1, sequence: 1, ordinal: 1, observedAt: 5, body: { kind: "message", role: "user", text, from: { kind: "owner" } } } as JournalRow);
const t = ((key: string) => key) as Parameters<typeof rowsToMessages>[1];

test("the owner's message shows an attached picture as a picture and another file as a chip with its name, not as a path", () => {
  const [message] = rowsToMessages([row(`@${HOME}/paste-20261202-125807-94b03f59.png @${HOME}/note-20261202-125920-01d9f047.txt what is the code?`)], t);
  expect(message!.role).toBe("user");
  const [picture, file, words] = message!.blocks;
  expect(file).toMatchObject({ type: "image-ref", mediaType: "application/octet-stream", alt: "note.txt" });
  expect(picture).toMatchObject({ type: "image-ref", mediaType: "image/png", alt: "paste.png" });
  expect((picture as { url: string }).url).toContain(`path=${encodeURIComponent(`${HOME}/paste-20261202-125807-94b03f59.png`)}`);
  expect(words).toEqual({ type: "text", text: "what is the code?" });
});

test("a message with no attachment is unchanged, and one of pictures only has no text block", () => {
  expect(rowsToMessages([row("plain @src/a.ts words")], t)[0]!.blocks).toEqual([{ type: "text", text: "plain @src/a.ts words" }]);
  expect(rowsToMessages([row(`@${HOME}/a-20261202-125807-94b03f59.png`)], t)[0]!.blocks.map((block) => block.type)).toEqual(["image-ref"]);
});
