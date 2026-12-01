// A confirmation that says what happens, with Cancel focused first (as DeleteBotDialog): used for removing a
// member and for closing a swarm. The work runs here; a refusal stays in the dialog.
import { useState } from "react";

import { useT } from "../lib/i18n.ts";
import { Button } from "../orca/ui/button.tsx";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../orca/ui/dialog.tsx";
import { LoadingSpinner } from "../orca/ui/LoadingSpinner.tsx";

export function ConfirmDialog({ open, title, body, action, onOpenChange, run }: {
  open: boolean;
  title: string;
  body: string;
  /** the destructive button's word */
  action: string;
  onOpenChange: (open: boolean) => void;
  /** null when done, else the refusal to show */
  run: () => Promise<string | null>;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (next: boolean): void => {
    if (busy) return;
    if (!next) setError(null);
    onOpenChange(next);
  };
  const confirm = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const refused = await run();
    setBusy(false);
    if (refused === null) onOpenChange(false); else setError(refused);
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent size="confirm" busy={busy} initialFocus="cancel" className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        {error !== null ? <p role="alert" className="swarm-error">{error}</p> : null}
        <DialogFooter>
          <Button variant="outline" size="sm" data-dialog-cancel disabled={busy} className="pointer-coarse:min-h-11" onClick={() => change(false)}>{t("Cancel")}</Button>
          <Button variant="destructive" size="sm" disabled={busy} className="pointer-coarse:min-h-11" onClick={() => void confirm()}>
            {busy ? <LoadingSpinner className="size-4" /> : null}
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
