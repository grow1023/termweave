// Overview: the title and project, how many members are in each state, the engine's stall notice while there
// is one, and Close (with a confirmation) for the owner of an open swarm.
import { useState } from "react";
import { AlarmClock, Archive } from "lucide-react";

import type { Swarm, SwarmPost } from "../../shared/swarm.ts";
import { useLocale, useT } from "../lib/i18n.ts";
import { Button } from "../orca/ui/button.tsx";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { StateDot, stateWord } from "./labels.tsx";
import { countByState, SWARM_STATES } from "./model.ts";

export function OverviewTab({ swarm, stallPost, close }: {
  swarm: Swarm;
  /** the engine's post the stall names, when the board has it */
  stallPost: SwarmPost | null;
  /** null: this device only watches, or the swarm is already closed */
  close: (() => Promise<string | null>) | null;
}) {
  const t = useT();
  const locale = useLocale();
  const [confirming, setConfirming] = useState(false);
  const counts = countByState(swarm.members);
  const when = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="swarm-panel-pad">
      <div className="swarm-field">
        <h3 className="swarm-view-title">{swarm.title}</h3>
        <span className="swarm-view-sub">
          <span className="swarm-mono">{swarm.project}</span>
          <span>{t("Started {when}", { when: when.format(swarm.created_at) })}</span>
          {swarm.closed_at !== null ? <span className="swarm-chip">{t("Closed {when}", { when: when.format(swarm.closed_at) })}</span> : null}
        </span>
      </div>
      <ul className="swarm-counts" aria-label={t("Members by state")}>
        {SWARM_STATES.map((state) => (
          <li key={state} className="swarm-count">
            <span className="swarm-count-n">{counts[state]}</span>
            <span className="swarm-state"><StateDot state={state} />{stateWord(state, t)}</span>
          </li>
        ))}
      </ul>
      {swarm.stall !== null ? (
        <div className="swarm-stall" role="status">
          <AlarmClock aria-hidden="true" />
          <div>
            <strong>{t("Nobody is working, and the job is not marked done.")}</strong>{" "}
            {t("The engine asked @{name} to say what is left or that the job is done.", { name: swarm.stall.to })}
            {stallPost !== null ? <p className="swarm-member-brief" style={{ marginTop: 4 }}>{stallPost.text}</p> : null}
          </div>
        </div>
      ) : null}
      {close !== null ? (
        <div className="swarm-overview-foot">
          <Button type="button" variant="outline" size="sm" className="pointer-coarse:min-h-11" onClick={() => setConfirming(true)}>
            <Archive aria-hidden="true" />{t("Close swarm")}
          </Button>
          <span className="swarm-hint">{t("Nothing more is posted or added once it is closed.")}</span>
          {confirming ? (
            <ConfirmDialog open title={t("Close this swarm?")}
              body={t("Nothing more can be posted or added. The board and the roster stay readable.")}
              action={t("Close swarm")} onOpenChange={setConfirming} run={close} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
