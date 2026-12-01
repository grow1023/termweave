// The words and the dot for a member's state and role. The state's colour is a small dot beside its word
// (never a stripe); the word carries the meaning, so the colour is never the only sign.
import type { SwarmMemberState, SwarmRole } from "../../shared/swarm.ts";
import { useT, type Translate } from "../lib/i18n.ts";

export function stateWord(state: SwarmMemberState, t: Translate): string {
  switch (state) {
    case "working": return t("Working");
    case "resting": return t("Resting");
    case "asking": return t("Waits for approval");
    case "stopped": return t("Halted");
  }
}

export function roleWord(role: SwarmRole, t: Translate): string {
  switch (role) {
    case "coordinator": return t("Coordinator");
    case "worker": return t("Worker");
    case "verifier": return t("Verifier");
  }
}

export function StateDot({ state }: { state: SwarmMemberState }) {
  return <span className="swarm-dot" data-state={state} aria-hidden="true" />;
}

/** The dot and the word together. */
export function StateLabel({ state }: { state: SwarmMemberState }) {
  const t = useT();
  return <span className="swarm-state" data-state={state}><StateDot state={state} />{stateWord(state, t)}</span>;
}
