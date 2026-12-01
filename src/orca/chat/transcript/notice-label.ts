// TermWeave's own: the label a notice row shows. Pure: no React.
import type { Translate } from "../../../lib/i18n.ts";
import type { NativeChatTextBlock } from "../shared/index.ts";

/**
 * A notice text block that names who sent it. A session bot's chat builds one for TermWeave mail (a
 * worker's report, a schedule that fired, an item answer): `noticeLabel` is the mail's own label, or
 * null when the mail has none. The pane chat's notices have no such field.
 */
export interface LabelledNoticeBlock extends NativeChatTextBlock {
  noticeLabel: string | null;
}

export function isLabelledNotice(block: NativeChatTextBlock): block is LabelledNoticeBlock {
  return "noticeLabel" in block;
}

/**
 * Where unlabelled TermWeave mail came from, read off the fixed opening that server/bots/runtime.ts
 * writes. Decision: runtime mail is stored with `label: null` (its tests pin that), and its first words
 * are TermWeave's own, never the model's, so they name the source as surely as a label would.
 */
function mailSource(text: string, t: Translate): string | null {
  if (text.startsWith("[TermWeave schedule]")) return t("Automation run");
  if (text.startsWith("[TermWeave] Worker ")) return t("Worker report");
  if (/^\[TermWeave\] Your owner .*\bitem #\d+/.test(text)) return t("Item update");
  if (text.startsWith("[TermWeave] You were just created")) return t("New bot");
  return null;
}

/**
 * The notice row's label. Decision: the pane chat's notices keep Orca's "Background result delivered";
 * TermWeave mail shows its own label as plain text (it is data, never a translation key) bar the swarm's
 * fixed `swarm`, unlabelled mail shows where it came from, and anything else a neutral label.
 */
export function noticeLabel(block: NativeChatTextBlock, t: Translate): string {
  if (!isLabelledNotice(block)) return t("Background result delivered");
  const own = block.noticeLabel?.trim() ?? "";
  if (own === "swarm") return t("Swarm");
  if (own !== "") return own;
  return mailSource(block.text, t) ?? t("TermWeave message");
}
