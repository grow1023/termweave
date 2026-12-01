// One swarm, open: a dialog (the whole screen on a phone) with three tabs, Board, Members and Overview. This
// file owns the polling and the owner's actions; the tabs only show what they are given. A device that only
// watches, and a closed swarm, get no write controls.
import { useCallback, useRef, useState, type KeyboardEvent } from "react";

import type { Swarm, SwarmPost } from "../../shared/swarm.ts";
import { useT } from "../lib/i18n.ts";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../orca/ui/dialog.tsx";
import { isEngineMissing, swarmApi, swarmErrorText, type NewMember } from "./api.ts";
import { BoardTab, type BoardSend } from "./BoardTab.tsx";
import { MembersTab, type MemberTools } from "./MembersTab.tsx";
import { OverviewTab } from "./OverviewTab.tsx";
import { liveNames } from "./model.ts";
import { useSwarmPoll } from "./useSwarmPoll.ts";

export type SwarmTab = "board" | "members" | "overview";
const TABS: readonly SwarmTab[] = ["board", "members", "overview"];

function TabList({ tab, onTab, idBase }: { tab: SwarmTab; onTab: (tab: SwarmTab) => void; idBase: string }) {
  const t = useT();
  const refs = useRef<Record<SwarmTab, HTMLButtonElement | null>>({ board: null, members: null, overview: null });
  const label = (id: SwarmTab): string => id === "board" ? t("Board") : id === "members" ? t("Members") : t("Overview");
  // arrows move between tabs and select them (WAI-ARIA tabs, automatic activation)
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const at = TABS.indexOf(tab);
    const next = event.key === "ArrowRight" ? TABS[(at + 1) % TABS.length]
      : event.key === "ArrowLeft" ? TABS[(at + TABS.length - 1) % TABS.length]
        : event.key === "Home" ? TABS[0] : event.key === "End" ? TABS[TABS.length - 1] : undefined;
    if (next === undefined) return;
    event.preventDefault();
    onTab(next);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={t("Swarm views")} className="swarm-tabs" onKeyDown={onKeyDown}>
      {TABS.map((id) => (
        <button key={id} ref={(element) => { refs.current[id] = element; }} type="button" role="tab" id={`${idBase}-tab-${id}`}
          aria-selected={tab === id} aria-controls={`${idBase}-panel-${id}`} tabIndex={tab === id ? 0 : -1}
          className="swarm-tab" onClick={() => onTab(id)}>{label(id)}</button>
      ))}
    </div>
  );
}

/** The view's body for a swarm that loaded: the tabs and the panel. Exported for the render tests. */
export function SwarmBody({ swarm, posts, loaded, tab, onTab, readOnly, actions }: {
  swarm: Swarm;
  posts: readonly SwarmPost[];
  loaded: boolean;
  tab: SwarmTab;
  onTab: (tab: SwarmTab) => void;
  readOnly: boolean;
  actions: { send: BoardSend; members: MemberTools; close: () => Promise<string | null> };
}) {
  const writable = !readOnly && swarm.closed_at === null;
  const idBase = `swarm-${swarm.id}`;
  const stallPost = swarm.stall === null ? null : posts.find((post) => post.seq === swarm.stall!.seq) ?? null;
  return (
    <>
      <TabList tab={tab} onTab={onTab} idBase={idBase} />
      <div role="tabpanel" id={`${idBase}-panel-${tab}`} aria-labelledby={`${idBase}-tab-${tab}`} className="swarm-panel">
        {tab === "board" ? <BoardTab posts={posts} loaded={loaded} send={writable ? actions.send : null} names={liveNames(swarm.members)} />
          : tab === "members" ? <MembersTab members={swarm.members} tools={writable ? actions.members : null} />
            : <OverviewTab swarm={swarm} stallPost={stallPost} close={writable ? actions.close : null} />}
      </div>
    </>
  );
}

export function SwarmView({ swarmId, readOnly, onClose }: { swarmId: string; readOnly: boolean; onClose: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<SwarmTab>("board");
  const poll = useSwarmPoll(swarmId, open);
  const { apply, addPost } = poll;

  // each action answers null when done, else the refusal in the owner's words
  const attempt = useCallback(async (work: () => Promise<void>): Promise<string | null> => {
    try { await work(); return null; } catch (failure) { return swarmErrorText(failure, t); }
  }, [t]);
  const actions = {
    send: (text: string) => attempt(async () => { const post = await swarmApi.post(swarmId, text); if (post) addPost(post); }),
    members: {
      add: (member: NewMember) => attempt(async () => apply(await swarmApi.addMember(swarmId, member))),
      remove: (name: string) => attempt(async () => apply(await swarmApi.removeMember(swarmId, name))),
    },
    close: () => attempt(async () => apply(await swarmApi.close(swarmId))),
  };

  const change = (next: boolean): void => { setOpen(next); if (!next) onClose(); };
  const missing = poll.swarm === null && isEngineMissing(poll.error);
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="swarm-view" closeLabel={t("Close")} aria-describedby={undefined}>
        <div className="swarm-view-head">
          <DialogTitle className="swarm-view-title">{poll.swarm?.title ?? t("Swarm")}</DialogTitle>
          {poll.swarm !== null ? (
            <DialogDescription asChild>
              <span className="swarm-view-sub">
                <span className="swarm-mono">{poll.swarm.project}</span>
                {poll.swarm.closed_at !== null ? <span className="swarm-chip">{t("Closed")}</span> : null}
                {readOnly ? <span className="swarm-chip">{t("Watching only")}</span> : null}
              </span>
            </DialogDescription>
          ) : null}
        </div>
        {missing ? <p className="swarm-engine-missing">{t("The swarm engine is not installed on this server.")}</p>
          : poll.swarm === null
            ? <p className="swarm-engine-missing" role={poll.error ? "alert" : "status"}>{poll.error ? swarmErrorText(poll.error, t) : t("Loading…")}</p>
            : <>
              {poll.error !== null ? <p className="swarm-note" role="alert">{t("Could not refresh: {why}", { why: swarmErrorText(poll.error, t) })}</p> : null}
              <SwarmBody swarm={poll.swarm} posts={poll.posts} loaded tab={tab} onTab={setTab} readOnly={readOnly} actions={actions} />
            </>}
      </DialogContent>
    </Dialog>
  );
}
