// From stablyai/orca (MIT, Copyright (c) 2026 Lovecast Inc.), src/renderer/src/components/native-chat/queue/NativeChatQueuedMessageList.tsx
// and NativeChatQueuedMessageCard.tsx (the frame and row classes, as src/orca/chat/composer/QueuedMessages.tsx copies them); adapted for TermWeave.
// Decision: a session bot's queue is the server's. A waiting row of the owner (held here, or sent and not taken in yet) has Send now and
// Edit (the owner asked for both, 2026-11-30); there is no discard (not asked for). Each row says its state.
import { stripCompanionContext } from "../../../../shared/companion.ts";
import { useId, useState } from "react";
import { AlertCircle, ChevronDown, ChevronUp, ListEnd, Pencil, Send } from "lucide-react";

import { Button } from "../../ui/button.tsx";
import { LoadingSpinner } from "../../ui/LoadingSpinner.tsx";
import { useT, type Translate } from "../../../lib/i18n.ts";
import type { QueueEntry, QueueEntryState } from "./queue-entries.ts";

function stateWord(state: QueueEntryState, t: Translate, cardWaits: boolean): string {
  switch (state) {
    case "sending": return t("Sending…");
    // the turn does not end by itself while a card waits: say what the owner must do
    case "queued": return cardWaits ? t("Waits for your answer on the card above") : t("Waits for the current turn to end");
    case "delivering": return t("Sent, waiting for the bot to take it in");
    // nothing reads it any more: say what sends it (the owner saw "waiting for the bot" for 17 hours, 2026-12-02)
    case "orphaned": return t("Not confirmed: its chat closed before the bot answered. Send now sends it again.");
    case "undelivered": return t("Not confirmed: the bot's process ended. Send it again if it does not answer.");
  }
}

/** Send now and Edit; each answers null when done, else why not. null: this device only watches. */
export type QueueTools = { sendNow: (id: string) => Promise<string | null>; edit: (id: string, text: string) => Promise<string | null> } | null;

function QueueRow({ entry, index, tools, cardWaits }: { entry: QueueEntry; index: number; tools: QueueTools; cardWaits: boolean }) {
  const t = useT();
  // a companion's message waits with the server's context block in front: the owner sees their own words
  const own = stripCompanionContext(entry.text);
  const line = own.replace(/\s+/g, " ").trim();
  const failed = entry.state === "undelivered" || entry.state === "orphaned";
  // the editor and the notice stay with the row when the message leaves the queue meanwhile
  const [draft, setDraft] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const run = async (work: () => Promise<string | null>, after?: () => void): Promise<void> => {
    setPending(true);
    setNotice(null);
    const refused = await work();
    setPending(false);
    setNotice(refused);
    if (refused === null) after?.();
  };
  const save = (): void => {
    if (tools === null || draft === null || draft.trim() === "" || pending) return;
    void run(() => tools.edit(entry.id, draft), () => setDraft(null));
  };
  // a sent message can still be taken back until the bot takes it in
  const showTools = tools !== null && draft === null && (entry.state === "queued" || entry.state === "delivering" || entry.state === "orphaned");
  return (
    <li data-queued-message-id={entry.id} data-queued-message-state={entry.state} className="relative px-2.5 py-1.5">
      <div className="flex items-start gap-1">
        <span className="relative mt-0.5 flex size-3.5 shrink-0 items-center justify-center">
          {failed ? <AlertCircle className="size-3.5 text-destructive" aria-hidden />
            : entry.state === "sending" ? <LoadingSpinner className="size-3" />
              : <ListEnd className="size-3.5 text-muted-foreground" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <span className="sr-only">{t("Message {n}", { n: index + 1 })}</span>
          {draft === null ? <p className="truncate text-sm text-foreground" title={own}>{line}</p> : null}
          <p className={failed ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{stateWord(entry.state, t, cardWaits)}</p>
          {notice !== null ? <p role="status" className="text-xs text-destructive">{notice}</p> : null}
        </div>
        {showTools ? (
          <div className="flex shrink-0 items-center gap-1">
            <Button type="button" variant="ghost" size="icon-xs" aria-label={t("Edit message")} title={t("Edit message")} disabled={pending}
              onClick={() => { setNotice(null); setDraft(own); }} className="pointer-coarse:size-11">
              <Pencil className="size-3.5" aria-hidden />
            </Button>
            <Button type="button" variant="ghost" size="xs" aria-label={t("Send now")} disabled={pending}
              onClick={() => void run(() => tools.sendNow(entry.id))} className="pointer-coarse:h-11">
              {pending ? <LoadingSpinner className="size-3" /> : <Send className="size-3" aria-hidden />}
              {t("Send now")}
            </Button>
          </div>
        ) : null}
      </div>
      {draft !== null ? (
        <div className="mt-1 pl-4.5">
          <textarea value={draft} autoFocus rows={Math.min(4, Math.max(2, draft.split("\n").length))}
            aria-label={t("Held message {n}", { n: index + 1 })} disabled={pending}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape") { event.preventDefault(); setDraft(null); setNotice(null); }
              else if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); save(); }
            }}
            className="scrollbar-sleek block max-h-60 w-full resize-none overflow-y-auto rounded-md border border-border bg-chat-canvas px-2 py-1 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:text-base" />
          <div className="mt-1 flex justify-end gap-1">
            <Button type="button" variant="ghost" size="xs" disabled={pending} onClick={() => { setDraft(null); setNotice(null); }} className="pointer-coarse:h-11">{t("Cancel")}</Button>
            <Button type="button" variant="secondary" size="xs" disabled={pending || draft.trim() === ""} onClick={save} className="pointer-coarse:h-11">{t("Save")}</Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** The owner's messages that are not in the chat yet, above the composer in Orca's queue frame. */
export function SessionQueue({ entries, tools, cardWaits = false }: { entries: QueueEntry[]; tools: QueueTools; cardWaits?: boolean }) {
  const t = useT();
  const listId = useId();
  const [expanded, setExpanded] = useState(true);
  if (entries.length === 0) return <div aria-live="polite" data-native-chat-queue="" className="relative shrink-0" />;
  return (
    <div aria-live="polite" data-native-chat-queue="" className="relative shrink-0">
      <section aria-label={t("Messages not in the chat yet")} className="@container shrink-0 bg-chat-pane px-3 pt-2 sm:px-4">
        <div className="mx-auto w-full max-w-(--chat-content-max-width) rounded-lg border border-border bg-muted/50 text-xs text-muted-foreground shadow-xs">
          <div data-native-chat-dock-pinned="" className="flex h-8 items-center gap-1 px-1.5 pointer-coarse:h-11">
            <button type="button" aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded(!expanded)}
              className="group/queue-header flex h-6 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1.5 text-left outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11">
              <span className="min-w-0 truncate">
                <span className="font-medium text-foreground group-hover/queue-header:text-accent-foreground">
                  {entries.length === 1 ? t("1 message waiting") : t("{n} messages waiting", { n: entries.length })}
                </span>
              </span>
              {expanded ? <ChevronUp className="size-3 shrink-0" aria-hidden /> : <ChevronDown className="size-3 shrink-0" aria-hidden />}
            </button>
          </div>
          <ul id={listId} hidden={!expanded} aria-label={t("Messages not in the chat yet")} className="scrollbar-sleek max-h-40 overflow-y-auto px-1.5 pb-1.5 has-[textarea]:max-h-72">
            {entries.map((entry, index) => <QueueRow key={entry.id} entry={entry} index={index} tools={tools} cardWaits={cardWaits} />)}
          </ul>
        </div>
      </section>
    </div>
  );
}
