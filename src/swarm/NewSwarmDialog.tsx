// New swarm: a title and the project (a git root) the members work in. The engine checks both; its refusal
// shows under the field it is about. Built like NewBotDialog: Orca's dialog, label over each field.
import { useId, useRef, useState, type FormEvent } from "react";

import type { Swarm } from "../../shared/swarm.ts";
import { SWARM_LIMITS } from "../../shared/swarm.ts";
import { useT } from "../lib/i18n.ts";
import { Button } from "../orca/ui/button.tsx";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../orca/ui/dialog.tsx";
import { Input } from "../orca/ui/input.tsx";
import { Label } from "../orca/ui/label.tsx";
import { LoadingSpinner } from "../orca/ui/LoadingSpinner.tsx";
import { SwarmApiError, swarmApi, swarmErrorText } from "./api.ts";

function NewSwarmForm({ onClose, onCreated }: { onClose: () => void; onCreated: (swarm: Swarm) => void }) {
  const t = useT();
  const titleId = useId();
  const projectId = useId();
  const errorId = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const projectRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [project, setProject] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: "title" | "project" | null; text: string } | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    if (!title.trim()) { setError({ field: "title", text: t("Add a title") }); titleRef.current?.focus(); return; }
    if (!project.trim()) { setError({ field: "project", text: t("Add the project folder") }); projectRef.current?.focus(); return; }
    setBusy(true);
    setError(null);
    try {
      const swarm = await swarmApi.create({ title: title.trim(), project: project.trim() });
      onClose();
      onCreated(swarm);
    } catch (failure) {
      const code = failure instanceof SwarmApiError ? failure.code : null;
      const field = code === "invalid_title" ? "title" : code === "invalid_project" ? "project" : null;
      setError({ field, text: swarmErrorText(failure, t) });
      (field === "project" ? projectRef : titleRef).current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const invalid = (field: "title" | "project"): boolean => error?.field === field;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("New swarm")}</DialogTitle>
        <DialogDescription>{t("A few bots work on one job in one project and talk on one board.")}</DialogDescription>
      </DialogHeader>
      <form className="swarm-panel-pad" style={{ padding: 0 }} onSubmit={(event) => void submit(event)}>
        <div className="swarm-field">
          <Label variant="settings" htmlFor={titleId}>{t("Title")}</Label>
          <Input ref={titleRef} id={titleId} autoFocus autoComplete="off" value={title} disabled={busy} maxLength={SWARM_LIMITS.titleChars}
            aria-invalid={invalid("title") || undefined} aria-describedby={invalid("title") ? errorId : undefined}
            placeholder={t("What the swarm works on")} className="pointer-coarse:min-h-11"
            onChange={(event) => { setTitle(event.target.value); setError(null); }} />
        </div>
        <div className="swarm-field">
          <Label variant="settings" htmlFor={projectId}>{t("Project folder")}</Label>
          <Input ref={projectRef} id={projectId} autoComplete="off" spellCheck={false} value={project} disabled={busy}
            aria-invalid={invalid("project") || undefined} aria-describedby={invalid("project") ? errorId : undefined}
            placeholder={t("A git repository, e.g. ~/projects/app")} className="pointer-coarse:min-h-11"
            onChange={(event) => { setProject(event.target.value); setError(null); }} />
        </div>
        {error !== null ? <p id={errorId} role="alert" className="swarm-error">{error.text}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" size="sm" disabled={busy} className="pointer-coarse:min-h-11" onClick={onClose}>{t("Cancel")}</Button>
          <Button type="submit" size="sm" disabled={busy} className="pointer-coarse:min-h-11">
            {busy ? <LoadingSpinner className="size-4" /> : null}
            {t("Create")}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

export function NewSwarmDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated: (swarm: Swarm) => void }) {
  const t = useT();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="form" showCloseButton closeLabel={t("Close")} className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto">
        <NewSwarmForm onClose={() => onOpenChange(false)} onCreated={onCreated} />
      </DialogContent>
    </Dialog>
  );
}
