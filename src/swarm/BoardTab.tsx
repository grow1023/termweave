// The board: every post, oldest first, with the engine's mentions marked and its stall notices set apart, and
// the owner's composer under it. New posts keep the view at the bottom only when the reader was already there.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { AlarmClock, Send } from "lucide-react";

import type { SwarmPost } from "../../shared/swarm.ts";
import { useLocale, useT } from "../lib/i18n.ts";
import { Button } from "../orca/ui/button.tsx";
import { Textarea } from "../orca/ui/textarea.tsx";
import { LoadingSpinner } from "../orca/ui/LoadingSpinner.tsx";
import { SWARM_LIMITS } from "../../shared/swarm.ts";
import { isAtBottom, shouldSend, splitMentions } from "./model.ts";

// the server renderer (tests) has no layout to measure
const useBrowserLayoutEffect = typeof document === "undefined" ? useEffect : useLayoutEffect;

function PostText({ post }: { post: SwarmPost }) {
  return (
    <p className="swarm-post-text">
      {splitMentions(post.text, post.mentions).map((part, index) => part.kind === "mention"
        ? <mark key={index} className="swarm-mention">@{part.name}</mark>
        : <span key={index}>{part.text}</span>)}
    </p>
  );
}

function PostRow({ post, time }: { post: SwarmPost; time: Intl.DateTimeFormat }) {
  const t = useT();
  const engine = post.from === "engine";
  return (
    <li className="swarm-post" data-from={engine ? "engine" : post.from === "owner" ? "owner" : "member"} data-seq={post.seq}>
      <div className="swarm-post-head">
        {engine
          ? <span className="swarm-post-engine"><AlarmClock aria-hidden="true" />{t("Stall notice")}</span>
          : <span className="swarm-post-from">{post.from === "owner" ? t("You") : `@${post.from}`}</span>}
        <time dateTime={new Date(post.at).toISOString()}>{time.format(post.at)}</time>
      </div>
      <PostText post={post} />
    </li>
  );
}

/** Sends one post; null when sent, else the refusal. */
export type BoardSend = (text: string) => Promise<string | null>;

function Composer({ send, names }: { send: BoardSend; names: readonly string[] }) {
  const t = useT();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (): Promise<void> => {
    if (busy || text.trim() === "") return;
    setBusy(true);
    setError(null);
    const refused = await send(text);
    setBusy(false);
    if (refused === null) setText(""); else setError(refused);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (!shouldSend({ key: event.key, shiftKey: event.shiftKey, isComposing: event.nativeEvent.isComposing, keyCode: event.keyCode })) return;
    event.preventDefault();
    void submit();
  };
  return (
    <div className="swarm-composer">
      <div className="swarm-composer-row">
        <Textarea value={text} rows={2} maxLength={SWARM_LIMITS.postChars} disabled={busy} aria-label={t("Post to the board")}
          placeholder={t("Post to the board")} onChange={(event) => { setText(event.target.value); setError(null); }} onKeyDown={onKeyDown} />
        <Button type="button" size="sm" disabled={busy || text.trim() === ""} className="pointer-coarse:min-h-11" onClick={() => void submit()}>
          {busy ? <LoadingSpinner className="size-4" /> : <Send aria-hidden="true" />}
          {t("Send")}
        </Button>
      </div>
      {error !== null ? <p role="alert" className="swarm-error">{error}</p> : null}
      <p className="swarm-hint">
        {t("Enter sends, Shift+Enter starts a new line.")} {t("@name reaches a member.")}
        {names.length > 0 ? ` ${t("Members: {names}", { names: names.map((name) => `@${name}`).join(" ") })}` : ""}
      </p>
    </div>
  );
}

export function BoardTab({ posts, loaded, send, names }: {
  posts: readonly SwarmPost[];
  /** the first read is in */
  loaded: boolean;
  /** null: no composer (this device only watches, or the swarm is closed) */
  send: BoardSend | null;
  /** live members, for the composer's hint */
  names: readonly string[];
}) {
  const t = useT();
  const locale = useLocale();
  const time = new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const listRef = useRef<HTMLOListElement>(null);
  const atBottom = useRef(true);
  const lastSeq = posts.length > 0 ? posts[posts.length - 1]!.seq : 0;
  useBrowserLayoutEffect(() => {
    const list = listRef.current;
    if (list && atBottom.current) list.scrollTop = list.scrollHeight;
  }, [lastSeq]);
  return (
    <>
      <ol ref={listRef} className="swarm-board" aria-label={t("Board")} aria-live="polite" tabIndex={0}
        onScroll={(event) => { atBottom.current = isAtBottom(event.currentTarget); }}>
        {!loaded ? <li className="swarm-note" role="status">{t("Loading…")}</li>
          : posts.length === 0 ? <li className="swarm-note">{t("Nothing on the board yet.")}</li>
            : posts.map((post) => <PostRow key={post.seq} post={post} time={time} />)}
      </ol>
      {send !== null ? <Composer send={send} names={names} /> : null}
    </>
  );
}
