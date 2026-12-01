// The Swarms group of the sidebar, under Bots: the swarms, newest first, a New swarm button for the owner,
// and the open swarm's view. The list is read when the sidebar mounts and after each change made here; the
// open view polls on its own (useSwarmPoll). A server without the engine gets one sentence; a server with
// no swarm routes at all gets nothing.
import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";

import type { Swarm } from "../../shared/swarm.ts";
import { useT } from "../lib/i18n.ts";
import { OrcaRoot } from "../orca/OrcaRoot.tsx";
import { isEngineMissing, isNoRoutes, swarmApi, swarmErrorText } from "./api.ts";
import { SwarmListView, type SwarmListState } from "./SwarmList.tsx";
import { NewSwarmDialog } from "./NewSwarmDialog.tsx";
import { SwarmView } from "./SwarmView.tsx";
import "./swarm.css";

export function SidebarSwarmsSection({ readOnly }: { readOnly: boolean }) {
  const t = useT();
  const [state, setState] = useState<SwarmListState>({ kind: "loading" });
  const [openId, setOpenId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const load = useCallback(async (signal?: AbortSignal): Promise<void> => {
    try {
      const swarms = await swarmApi.list(signal);
      setState({ kind: "ready", swarms });
    } catch (failure) {
      if (signal?.aborted) return;
      if (isNoRoutes(failure)) setState({ kind: "absent" });
      else if (isEngineMissing(failure)) setState({ kind: "engine_missing" });
      else setState({ kind: "error", message: swarmErrorText(failure, t) });
    }
  }, [t]);

  useEffect(() => {
    const abort = new AbortController();
    void load(abort.signal);
    return () => abort.abort();
  }, [load]);

  if (state.kind === "absent") return null;
  const canCreate = !readOnly && state.kind === "ready";
  const created = (swarm: Swarm): void => {
    setState((current) => current.kind === "ready" ? { kind: "ready", swarms: [swarm, ...current.swarms.filter((s) => s.id !== swarm.id)] } : current);
    setOpenId(swarm.id);
  };
  // focus goes back to the row that opened the view (the dialog had no trigger to return to)
  const closeView = (): void => {
    const id = openId;
    setOpenId(null);
    void load();
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-swarm-row="${CSS.escape(id ?? "")}"]`)?.focus());
  };

  return (
    <section aria-label={t("Swarms")}>
      <OrcaRoot className="swarm-section">
        <div className="swarm-section-header">
          <span className="swarm-section-title">{t("Swarms")}</span>
          {canCreate ? (
            <button type="button" className="swarm-icon-button" aria-label={t("New swarm")} title={t("New swarm")} onClick={() => setNewOpen(true)}>
              <Plus aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <SwarmListView state={state} readOnly={readOnly} onOpen={setOpenId} onNew={() => setNewOpen(true)} onRetry={() => void load()} />
      </OrcaRoot>
      {newOpen ? <NewSwarmDialog open={newOpen} onOpenChange={setNewOpen} onCreated={created} /> : null}
      {openId !== null ? <SwarmView swarmId={openId} readOnly={readOnly} onClose={closeView} /> : null}
    </section>
  );
}
