import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SettingsProvider } from "../lib/settings.ts";
import { CompanionVoice } from "./CompanionVoice.tsx";

const render = (subject?: "companion" | "bot"): string => renderToStaticMarkup(createElement(SettingsProvider, {
  children: createElement(CompanionVoice, { companionId: "b1", connected: true, onAsk: async () => true, ...(subject ? { subject } : {}) }),
}));

test("in a bot's chat the Talk control names the bot; in the companion it names the companion", () => {
  const languages = Object.getOwnPropertyDescriptor(navigator, "languages");
  Object.defineProperty(navigator, "languages", { configurable: true, value: ["en"] });
  try {
    expect(render("bot")).toContain('data-voice-subject="bot"');
    expect(render("bot")).toContain("Talk to the bot");
    expect(render("bot")).not.toContain("the companion");
    expect(render()).toContain("Talk to the companion");
    expect(render()).toContain("data-companion-talk");
  } finally {
    if (languages) Object.defineProperty(navigator, "languages", languages); else Reflect.deleteProperty(navigator, "languages");
  }
});
