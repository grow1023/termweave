import { expect, test } from "bun:test";
import { mediaTypeOf, splitAttachments } from "./attachments.ts";

const HOME = "/home/u/.termweave/bots/b-1/.termweave"; // leakscan:allow: test fixture

test("a picture's mention leaves the text and is listed; the words stay", () => {
  const split = splitAttachments(`@${HOME}/paste-20261202-125807-94b03f59.png what is this?`);
  expect(split.attachments).toEqual([{ path: `${HOME}/paste-20261202-125807-94b03f59.png`, name: "paste.png", image: true }]);
  expect(split.text).toBe("what is this?");
});

test("another file's mention leaves the text too, and the file keeps its own name", () => {
  const split = splitAttachments(`read @${HOME}/note-20261202-125920-01d9f047.txt and @${HOME}/doc-20261202-125920-ce30dbea.pdf please`);
  expect(split.attachments.map((file) => [file.name, file.image])).toEqual([["note.txt", false], ["doc.pdf", false]]);
  expect(split.text).toBe("read and please");
});

test("a message of pictures only has no text left", () => {
  const split = splitAttachments(`@${HOME}/a-20261202-125807-94b03f59.png @${HOME}/b-20261202-125808-94b03f5a.JPG `);
  expect(split.attachments.map((file) => file.name)).toEqual(["a.png", "b.JPG"]);
  expect(split.text).toBe("");
});

test("a path the owner typed, an e-mail address and a mention inside a word are left as they are", () => {
  for (const text of ["look at @src/lib/api.ts", "mail a@b.co/.termweave/x", `see @${HOME}/readme.md`, `x@${HOME}/paste-20261202-125807-94b03f59.png`, "code  with   spaces"]) {
    expect(splitAttachments(text)).toEqual({ attachments: [], text });
  }
});

test("a Windows path and a name with a bracket", () => {
  const split = splitAttachments("@C:\\Users\\u\\bot\\.termweave\\re[1]-20261202-125807-94b03f59.log");
  expect(split.attachments[0]).toMatchObject({ name: "re[1].log", image: false, path: "C:\\Users\\u\\bot\\.termweave\\re[1]-20261202-125807-94b03f59.log" });
  expect(split.text).toBe("");
});

test("media types", () => {
  expect(mediaTypeOf("a.PNG")).toBe("image/png");
  expect(mediaTypeOf("a.jpg")).toBe("image/jpeg");
  expect(mediaTypeOf("a.txt")).toBe("application/octet-stream");
});
