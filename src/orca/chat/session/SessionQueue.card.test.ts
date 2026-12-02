import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SettingsProvider } from "../../../lib/settings.ts";
import { SessionQueue } from "./SessionQueue.tsx";

test("a held message says that it waits for the card, when a card waits", () => {
  const languages = Object.getOwnPropertyDescriptor(navigator, "languages");
  Object.defineProperty(navigator, "languages", { configurable: true, value: ["en"] });
  const render = (cardWaits: boolean): string => renderToStaticMarkup(createElement(SettingsProvider, {
    children: createElement(SessionQueue, { entries: [{ id: "x", text: "hello", state: "queued" }], tools: null, cardWaits }),
  }));
  try {
    expect(render(true)).toContain("Waits for your answer on the card above");
    expect(render(false)).toContain("Waits for the current turn to end");
    const sent = (state: "delivering" | "orphaned"): string => renderToStaticMarkup(createElement(SettingsProvider, {
      children: createElement(SessionQueue, { entries: [{ id: "x", text: "hello", state }], tools: { sendNow: async () => null, edit: async () => null } }),
    }));
    expect(sent("orphaned")).toContain("Not confirmed: its chat closed before the bot answered");
    expect(sent("orphaned")).toContain("Send now</button>");
    expect(sent("delivering")).toContain("Sent, waiting for the bot to take it in");
  } finally {
    if (languages) Object.defineProperty(navigator, "languages", languages); else Reflect.deleteProperty(navigator, "languages");
  }
});
