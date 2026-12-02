// What the tutor remembers of earlier spoken lessons in this project (server/lesson-memory.ts): the owner sees
// the entries and can clear them. Clearing asks first, in place: no browser dialog.
import { useCallback, useEffect, useState } from "react";
import type { LessonEntry } from "../../shared/companion.ts";
import { useT } from "../lib/i18n.ts";

export const LESSONS_EVENT = "termweave:companion-lessons";

export function CompanionLessons({ companionId }: { companionId: string | null }) {
  const t = useT();
  const [entries, setEntries] = useState<LessonEntry[]>([]);
  const [asking, setAsking] = useState(false);
  const load = useCallback(async (): Promise<void> => {
    if (companionId === null) { setEntries([]); return; }
    try {
      const response = await fetch(`/api/bots/${encodeURIComponent(companionId)}/lessons`);
      setEntries(response.ok ? ((await response.json()) as { entries: LessonEntry[] }).entries : []);
    } catch { setEntries([]); }
  }, [companionId]);
  useEffect(() => {
    void load();
    const again = (): void => { void load(); };
    window.addEventListener(LESSONS_EVENT, again);
    return () => window.removeEventListener(LESSONS_EVENT, again);
  }, [load]);
  const clear = async (): Promise<void> => {
    if (companionId === null) return;
    setAsking(false);
    try { await fetch(`/api/bots/${encodeURIComponent(companionId)}/lessons`, { method: "DELETE" }); } catch { /* the list below says what is left */ }
    void load();
  };
  if (entries.length === 0) return null;
  return (
    <details className="companion-lessons" data-companion-lessons="">
      <summary>{t("Earlier lessons ({n})", { n: entries.length })}</summary>
      <ul>
        {[...entries].reverse().map((entry) => (
          <li key={entry.at}>
            <span className="companion-lesson-topic">{entry.at.slice(0, 10)} · {entry.topic}</span>
            {entry.unclear !== "" && <span>{t("Still unclear: {text}", { text: entry.unclear })}</span>}
            {entry.next !== "" && <span>{t("Next: {text}", { text: entry.next })}</span>}
          </li>
        ))}
      </ul>
      {asking ? (
        <p className="companion-lessons-ask" role="alert">
          {t("Delete all lesson notes of this project? This cannot be undone.")}
          <button type="button" data-companion-lessons-confirm="" onClick={() => void clear()}>{t("Delete")}</button>
          <button type="button" onClick={() => setAsking(false)}>{t("Cancel")}</button>
        </p>
      ) : <button type="button" data-companion-lessons-clear="" onClick={() => setAsking(true)}>{t("Clear lesson notes")}</button>}
    </details>
  );
}
