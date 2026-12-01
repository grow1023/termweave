// The sidebar's list of swarms: one row each (title, live members by state, closed). Presentational: the
// section (SidebarSwarmsSection.tsx) reads the list and passes its state in.
import type { Swarm } from "../../shared/swarm.ts";
import { useT } from "../lib/i18n.ts";
import { StateDot, stateWord } from "./labels.tsx";
import { countByState } from "./model.ts";

export type SwarmListState =
  | { kind: "loading" }
  | { kind: "absent" }
  | { kind: "engine_missing" }
  | { kind: "error"; message: string }
  | { kind: "ready"; swarms: Swarm[] };

function SwarmRow({ swarm, onOpen }: { swarm: Swarm; onOpen: (id: string) => void }) {
  const t = useT();
  const counts = countByState(swarm.members);
  const closed = swarm.closed_at !== null;
  // the row's name for a screen reader says what the dots say
  const summary = [
    swarm.title,
    closed ? t("Closed") : null,
    counts.working > 0 ? `${stateWord("working", t)} ${counts.working}` : null,
    counts.asking > 0 ? `${stateWord("asking", t)} ${counts.asking}` : null,
    swarm.stall !== null ? t("Stalled") : null,
  ].filter((part): part is string => part !== null).join(", ");
  return (
    <li>
      <button type="button" className="swarm-row" data-swarm-row={swarm.id} aria-label={summary} title={swarm.title} onClick={() => onOpen(swarm.id)}>
        <span className="swarm-row-title">{swarm.title}</span>
        <span className="swarm-row-meta" aria-hidden="true">
          {closed ? <span className="swarm-chip">{t("Closed")}</span> : null}
          {counts.asking > 0 ? <><StateDot state="asking" />{counts.asking}</> : null}
          {counts.working > 0 ? <><StateDot state="working" />{counts.working}</> : null}
          {!closed && counts.asking === 0 && counts.working === 0 && swarm.members.length > 0 ? <StateDot state="resting" /> : null}
        </span>
      </button>
    </li>
  );
}

export function SwarmListView({ state, readOnly, onOpen, onNew, onRetry }: {
  state: SwarmListState;
  readOnly: boolean;
  onOpen: (id: string) => void;
  onNew: () => void;
  onRetry: () => void;
}) {
  const t = useT();
  switch (state.kind) {
    case "absent": return null;
    case "loading": return <p className="swarm-note" role="status">{t("Loading…")}</p>;
    case "engine_missing": return <p className="swarm-note">{t("The swarm engine is not installed on this server.")}</p>;
    case "error": return (
      <div className="swarm-note" role="alert">
        {state.message}{" "}
        <button type="button" className="swarm-link" onClick={onRetry}>{t("Retry")}</button>
      </div>
    );
    case "ready": {
      if (state.swarms.length === 0) {
        const text = t("No swarms yet. A swarm is a few bots working on one job on one board.");
        return readOnly
          ? <p className="swarm-note">{text}</p>
          : <button type="button" className="swarm-row swarm-note" onClick={onNew}>{text}</button>;
      }
      return <ul className="swarm-list">{state.swarms.map((swarm) => <SwarmRow key={swarm.id} swarm={swarm} onOpen={onOpen} />)}</ul>;
    }
  }
}
