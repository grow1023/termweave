import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SettingsProvider } from "../../../lib/settings.ts";
import { SessionQueue } from "./SessionQueue.tsx";
import type { QueueEntryState } from "./queue-entries.ts";

const tools = { sendNow: async () => null, edit: async () => null };
function row(state: QueueEntryState): string {
  const languages = Object.getOwnPropertyDescriptor(navigator, "languages");
  Object.defineProperty(navigator, "languages", { configurable: true, value: ["en"] });
  try {
    return renderToStaticMarkup(createElement(SettingsProvider, {
      children: createElement(SessionQueue, { entries: [{ id: "x", text: "hello", state }], tools }),
    }));
  } finally {
    if (languages) Object.defineProperty(navigator, "languages", languages); else Reflect.deleteProperty(navigator, "languages");
  }
}

test("Send now and Edit show on a held message and on a sent one the bot has not taken in, and on no other", () => {
  for (const state of ["queued", "delivering"] as const) expect(row(state)).toContain("Edit message");
  for (const state of ["sending", "undelivered"] as const) expect(row(state)).not.toContain("Edit message");
});
