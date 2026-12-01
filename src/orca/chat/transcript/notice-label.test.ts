import { describe, expect, test } from "bun:test";

import type { Translate } from "../../../lib/i18n.ts";
import { noticeLabel, type LabelledNoticeBlock } from "./notice-label.ts";

const t: Translate = (key) => key;
const mail = (text: string, label: string | null = null): LabelledNoticeBlock => ({ type: "text", text, presentation: "notice", noticeLabel: label });

describe("noticeLabel", () => {
  test("unlabelled runtime mail names its source from TermWeave's own opening words", () => {
    expect(noticeLabel(mail("[TermWeave schedule] Daily (automation a1):\nCheck the build."), t)).toBe("Automation run");
    expect(noticeLabel(mail("[TermWeave] Worker 1a2b3c4d (item #3) finished on branch bot/x/1a2b3c4d (/w). Its last lines…"), t)).toBe("Worker report");
    expect(noticeLabel(mail("[TermWeave] Worker 1a2b3c4d stopped: its terminal closed before it finished."), t)).toBe("Worker report");
    expect(noticeLabel(mail("[TermWeave] Your owner answered on item #4 (Ship it): yes"), t)).toBe("Item update");
    expect(noticeLabel(mail("[TermWeave] Your owner approved item #4 (Ship it) and it was done."), t)).toBe("Item update");
    expect(noticeLabel(mail("[TermWeave] You were just created. Reply with one short greeting that asks what to start on."), t)).toBe("New bot");
  });

  test("the swarm's fixed label is translated; any other label stays the mail's own words", () => {
    expect(noticeLabel(mail("[swarm Fix login] @lead: go", "swarm"), t)).toBe("Swarm");
    expect(noticeLabel(mail("[TermWeave schedule] Daily", "Nightly"), t)).toBe("Nightly");
  });

  test("mail with no label and no known opening keeps the neutral label", () => {
    expect(noticeLabel(mail("schedule fired"), t)).toBe("TermWeave message");
    expect(noticeLabel(mail("Worker report: [TermWeave schedule] quoted later"), t)).toBe("TermWeave message");
  });
});
