// The files the owner attached to a message. The composer writes each one into the text as `@<path>` (the path the
// server stored it at, `<bot home>/.termweave/<name>-<date>-<time>-<id>.<ext>`, server/paste.ts), because that is
// what Claude reads. The transcript shows them as what they are: a picture, or a chip with the file's own name.

export interface Attachment { path: string; name: string; image: boolean }

/** an `@` mention of a stored upload; the stamp the server adds is what tells it from a path the owner typed */
const MENTION = /(^|\s)@(\S*[\\/]\.termweave[\\/]([^\s\\/]+?)-\d{8}-\d{6}-[0-9a-f]{8}(\.[A-Za-z0-9]{1,8})?)(?=\s|$)/g;
/** what a browser draws in an <img> (the composer's own preview list plus avif) */
const IMAGE = /^\.(png|jpe?g|gif|webp|avif)$/i;

/** The attachments a message's text names, and the owner's words without their mentions. */
export function splitAttachments(text: string): { attachments: Attachment[]; text: string } {
  const attachments: Attachment[] = [];
  const shown = text.replace(MENTION, (_all, lead: string, path: string, stem: string, ext: string | undefined) => {
    const name = `${stem}${ext ?? ""}`;
    attachments.push({ path, name, image: ext !== undefined && IMAGE.test(ext) });
    return lead;
  });
  return { attachments, text: attachments.length === 0 ? text : shown.replace(/[ \t]{2,}/g, " ").trim() };
}

const MEDIA: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif" };
export const mediaTypeOf = (name: string): string => MEDIA[name.slice(name.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream";
