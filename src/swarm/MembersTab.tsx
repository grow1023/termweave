// Members: name, role, state and brief of each, the owner's form to add one, and Remove with a confirmation
// that says the member's chat stops. The engine checks the name, the role and the limits; the form only
// keeps the obvious from being sent.
import { useId, useState, type FormEvent } from "react";
import { UserMinus, UserPlus } from "lucide-react";

import type { SwarmMember, SwarmRole } from "../../shared/swarm.ts";
import { SWARM_LIMITS } from "../../shared/swarm.ts";
import { useT } from "../lib/i18n.ts";
import { Button } from "../orca/ui/button.tsx";
import { Input } from "../orca/ui/input.tsx";
import { Label } from "../orca/ui/label.tsx";
import { Textarea } from "../orca/ui/textarea.tsx";
import { LoadingSpinner } from "../orca/ui/LoadingSpinner.tsx";
import type { NewMember } from "./api.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { roleWord, StateLabel } from "./labels.tsx";
import { removable } from "./model.ts";

/** The owner's member tools; null when this device only watches or the swarm is closed. */
export interface MemberTools {
  add: (member: NewMember) => Promise<string | null>;
  remove: (name: string) => Promise<string | null>;
}

const ROLES: readonly SwarmRole[] = ["worker", "verifier", "coordinator"];

function AddMemberForm({ add, onDone }: { add: MemberTools["add"]; onDone: () => void }) {
  const t = useT();
  const ids = { name: useId(), role: useId(), brief: useId(), error: useId() };
  const [name, setName] = useState("");
  const [role, setRole] = useState<SwarmRole>("worker");
  const [brief, setBrief] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    if (!name.trim() || !brief.trim()) { setError(t("Add a name and a brief")); return; }
    setBusy(true);
    setError(null);
    const refused = await add({ name: name.trim(), role, brief: brief.trim() });
    setBusy(false);
    if (refused === null) onDone(); else setError(refused);
  };
  return (
    <form className="swarm-form" aria-label={t("Add member")} onSubmit={(event) => void submit(event)}>
      <div className="swarm-form-row">
        <div className="swarm-field">
          <Label variant="settings" htmlFor={ids.name}>{t("Name")}</Label>
          <Input id={ids.name} autoFocus autoComplete="off" spellCheck={false} value={name} disabled={busy} maxLength={SWARM_LIMITS.nameChars}
            placeholder={t("e.g. tester")} aria-describedby={error !== null ? ids.error : undefined} className="pointer-coarse:min-h-11"
            onChange={(event) => { setName(event.target.value.toLowerCase()); setError(null); }} />
        </div>
        <div className="swarm-field">
          <Label variant="settings" htmlFor={ids.role}>{t("Role")}</Label>
          <select id={ids.role} className="swarm-select" value={role} disabled={busy} onChange={(event) => setRole(event.target.value as SwarmRole)}>
            {ROLES.map((option) => <option key={option} value={option}>{roleWord(option, t)}</option>)}
          </select>
        </div>
      </div>
      <div className="swarm-field">
        <Label variant="settings" htmlFor={ids.brief}>{t("Brief")}</Label>
        <Textarea id={ids.brief} rows={3} value={brief} disabled={busy} maxLength={SWARM_LIMITS.briefChars}
          placeholder={t("What this member does. It is the member's only context besides the board.")}
          onChange={(event) => { setBrief(event.target.value); setError(null); }} />
      </div>
      {error !== null ? <p id={ids.error} role="alert" className="swarm-error">{error}</p> : null}
      <div className="swarm-form-actions">
        <Button type="button" variant="outline" size="sm" disabled={busy} className="pointer-coarse:min-h-11" onClick={onDone}>{t("Cancel")}</Button>
        <Button type="submit" size="sm" disabled={busy} className="pointer-coarse:min-h-11">
          {busy ? <LoadingSpinner className="size-4" /> : null}
          {t("Add member")}
        </Button>
      </div>
    </form>
  );
}

function MemberRow({ member, onRemove }: { member: SwarmMember; onRemove: (() => void) | null }) {
  const t = useT();
  return (
    <li className="swarm-member" data-state={member.state}>
      <div className="swarm-member-head">
        <span className="swarm-member-name">@{member.name}</span>
        <span className="swarm-chip">{roleWord(member.role, t)}</span>
        <StateLabel state={member.state} />
        {onRemove !== null ? (
          <span className="swarm-member-tools">
            <Button type="button" variant="ghost-destructive" size="sm" className="pointer-coarse:min-h-11" onClick={onRemove}
              aria-label={t("Remove @{name}", { name: member.name })}>
              <UserMinus aria-hidden="true" />{t("Remove from swarm")}
            </Button>
          </span>
        ) : null}
      </div>
      {member.brief ? <p className="swarm-member-brief">{member.brief}</p> : null}
    </li>
  );
}

export function MembersTab({ members, tools }: { members: readonly SwarmMember[]; tools: MemberTools | null }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const full = members.filter(removable).length >= SWARM_LIMITS.members;
  return (
    <div className="swarm-panel-pad">
      {members.length === 0
        ? <p className="swarm-note" style={{ margin: 0, padding: 0 }}>{t("No members yet.")}</p>
        : <ul className="swarm-members">
          {members.map((member) => (
            <MemberRow key={member.name} member={member} onRemove={tools !== null && removable(member) ? () => setRemoving(member.name) : null} />
          ))}
        </ul>}
      {tools !== null && adding ? <AddMemberForm add={tools.add} onDone={() => setAdding(false)} /> : null}
      {tools !== null && !adding ? (
        <div className="swarm-form-actions" style={{ justifyContent: "flex-start" }}>
          <Button type="button" variant="outline" size="sm" disabled={full} className="pointer-coarse:min-h-11" onClick={() => setAdding(true)}>
            <UserPlus aria-hidden="true" />{t("Add member")}
          </Button>
          {full ? <span className="swarm-hint">{t("A swarm has 6 members at most.")}</span> : null}
        </div>
      ) : null}
      {tools !== null && removing !== null ? (
        <ConfirmDialog open title={t("Remove @{name}?", { name: removing })}
          body={t("Its chat stops and it leaves the swarm. Its posts stay on the board.")}
          action={t("Remove from swarm")} onOpenChange={(open) => { if (!open) setRemoving(null); }}
          run={() => tools.remove(removing)} />
      ) : null}
    </div>
  );
}
