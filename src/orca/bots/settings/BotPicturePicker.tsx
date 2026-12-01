// From stablyai/orca (MIT, Copyright (c) 2026 Lovecast Inc.), src/renderer/src/components/bots/BotPicturePicker.tsx, NewBotPictureButton.tsx, BotPictureButton.tsx and BotPictureLook.tsx; adapted for TermWeave.
// The picture picker: one titled row per set (beasts of myth, cute creatures, little robots, animal explorers, friendly monsters), each row scrolling sideways. No uploads, outfits, tile colours or generated faces.
import { Check, ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { BOT_MASCOT_GROUPS, botMascot, type BotMascotGroupKey, type BotMascotId } from "../../../../shared/bots/avatar.ts";
import { mascotSrc } from "../../../components/BotVisuals.tsx";
import { useT } from "../../../lib/i18n.ts";
import { cn } from "../../cn.ts";
import { Popover, PopoverContent, PopoverTrigger } from "../../ui/popover.tsx";
import { BotAvatarTile } from "../BotAvatar.tsx";
import { findPicture, movePictureFocus } from "./picture-rows.ts";

export interface PictureChoice {
  /** `mascot:<id>` */
  avatar: string;
}

/** Every set as a titled row of tiles, in BOT_MASCOT_GROUPS order; a pick is reported at once. */
export function PictureChoices({ value, onPick }: { value: PictureChoice; onPick: (next: PictureChoice) => void }) {
  const t = useT();
  const mascot = botMascot({ id: "", avatar: value.avatar });
  const name = (id: BotMascotId): string => {
    switch (id) {
    case "haetae": return t("Haetae");
    case "dragon": return t("Dragon");
    case "phoenix": return t("Phoenix");
    case "kumiho": return t("Nine-tailed fox");
    case "bulgasari": return t("Bulgasari");
    case "qilin": return t("Qilin");
    case "kraken": return t("Kraken");
    case "griffin": return t("Griffin");
    case "hydra": return t("Hydra");
    case "cerberus": return t("Cerberus");
    case "minotaur": return t("Minotaur");
    case "chimera": return t("Chimera");
    case "pegasus": return t("Pegasus");
    case "basilisk": return t("Basilisk");
    case "sphinx": return t("Sphinx");
    case "fenrir": return t("Fenrir");
    case "jormungandr": return t("Jormungandr");
    case "thunderbird": return t("Thunderbird");
    case "manticore": return t("Manticore");
    case "cyclops": return t("Cyclops");
    case "dokkaebi": return t("Baby dokkaebi");
    case "unicorn": return t("Baby unicorn");
    case "yeti": return t("Baby yeti");
    case "merling": return t("Baby merling");
    case "tanuki": return t("Baby tanuki");
    case "kappa": return t("Baby kappa");
    case "jackalope": return t("Baby jackalope");
    case "selkie": return t("Baby selkie");
    case "cockatrice": return t("Baby cockatrice");
    case "baku": return t("Baby baku");
    case "rivet": return t("Rivet robot");
    case "gear": return t("Gear robot");
    case "dynamo": return t("Lightning robot");
    case "piston": return t("Piston robot");
    case "gauge": return t("Dial robot");
    case "bulb": return t("Light bulb robot");
    case "screen": return t("Screen robot");
    case "magnet": return t("Magnet robot");
    case "astrocat": return t("Astronaut cat");
    case "diverotter": return t("Diver otter");
    case "pilotowl": return t("Pilot owl");
    case "climbergoat": return t("Climber goat");
    case "captainwalrus": return t("Captain walrus");
    case "rangerhippo": return t("Explorer hippo");
    case "arcticpenguin": return t("Polar explorer penguin");
    case "cavemole": return t("Cave explorer mole");
    case "slime": return t("Slime monster");
    case "fuzzy": return t("Fuzzy monster");
    case "bigmouth": return t("Big-mouth monster");
    case "trieye": return t("Three-eyed monster");
    case "potato": return t("Potato monster");
    case "moss": return t("Moss monster");
    case "cloud": return t("Cloud monster");
    case "rock": return t("Rock monster");
    }
  };
  const title = (key: BotMascotGroupKey): string => {
    switch (key) {
    case "beasts": return t("Beasts of myth");
    case "cute": return t("Cute creatures");
    case "robots": return t("Little robots");
    case "explorers": return t("Animal explorers");
    case "monsters": return t("Friendly monsters");
    }
  };
  const rows = BOT_MASCOT_GROUPS.map((group) => group.ids);
  // One tab stop for all the tiles (the chosen one at first); arrow keys move inside and between rows.
  const [active, setActive] = useState<BotMascotId>(mascot);
  const tileRefs = useRef(new Map<BotMascotId, HTMLButtonElement>());
  const chosenRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    // Open with the chosen picture in view, centred in its row and inside the popup's list. Waits two
    // frames: on mount the popup has no size or place yet (measured: the row stayed at its start).
    const reveal = () => {
      const tile = chosenRef.current;
      const row = tile?.parentElement;
      if (!tile || !row) return;
      const at = tile.getBoundingClientRect();
      const box = row.getBoundingClientRect();
      row.scrollLeft += at.left + at.width / 2 - (box.left + box.width / 2);
      const list = row.closest<HTMLElement>(".overflow-y-auto");
      if (!list) return;
      const shown = tile.getBoundingClientRect();
      const view = list.getBoundingClientRect();
      if (shown.bottom > view.bottom) list.scrollTop += shown.bottom - view.bottom + 12;
      else if (shown.top < view.top) list.scrollTop -= view.top - shown.top + 12;
    };
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(reveal); });
    return () => cancelAnimationFrame(frame);
  }, []);
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, id: BotMascotId) => {
    const at = findPicture(rows, id);
    const next = at && movePictureFocus(rows.map((ids) => ids.length), at, event.key);
    if (!next) return;
    event.preventDefault();
    const target = rows[next.row]![next.col]!;
    setActive(target);
    tileRefs.current.get(target)?.focus();
  };
  return (
    <div role="group" aria-label={t("Picture")} className="flex flex-col gap-3">
      {BOT_MASCOT_GROUPS.map((group) => (
        <PictureRow key={group.key} label={title(group.key)}>
          {group.ids.map((id) => (
            <button
              key={id}
              ref={(node) => {
                if (node) tileRefs.current.set(id, node);
                else tileRefs.current.delete(id);
                if (id === mascot) chosenRef.current = node;
              }}
              type="button"
              aria-label={name(id)}
              title={name(id)}
              aria-pressed={id === mascot}
              tabIndex={id === active ? 0 : -1}
              onFocus={() => setActive(id)}
              onKeyDown={(event) => onKeyDown(event, id)}
              onClick={() => onPick({ avatar: `mascot:${id}` })}
              className={cn(
                "relative size-14 shrink-0 cursor-pointer snap-start rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                id === mascot && "ring-2 ring-foreground ring-offset-2 ring-offset-popover",
              )}
            >
              <BotAvatarTile src={mascotSrc(id)} fallback="" className="size-full rounded-[inherit]" />
              {id === mascot ? (
                <span aria-hidden className="absolute -right-1 -bottom-1 flex size-[18px] items-center justify-center rounded-full bg-foreground text-background shadow-[0_0_0_2px_var(--popover)]">
                  <Check className="size-3" strokeWidth={3} />
                </span>
              ) : null}
            </button>
          ))}
        </PictureRow>
      ))}
    </div>
  );
}

/**
 * One set's title and its tiles in a single row that scrolls sideways, snapping to a tile. Back and
 * forward buttons sit beside the title, since a plain mouse wheel only scrolls the list up and down.
 */
function PictureRow({ label, children }: { label: string; children: ReactNode }) {
  const t = useT();
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  const measure = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    const start = row.scrollLeft <= 1;
    const end = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1;
    setEnds((was) => (was.start === start && was.end === end ? was : { start, end }));
  }, []);
  useEffect(() => {
    measure();
    const row = rowRef.current;
    if (!row || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [measure]);
  const page = (direction: -1 | 1) => {
    const row = rowRef.current;
    if (row) row.scrollBy({ left: direction * Math.max(56, row.clientWidth - 64), behavior: "smooth" });
  };
  useEffect(() => {
    // A sideways trackpad swipe scrolls the row here: the dialog's scroll lock would swallow it. The
    // listener is native and not passive so preventDefault holds (React's onWheel is passive), and
    // snapping pauses during the swipe, or each few-pixel step would snap back to the same tile.
    const row = rowRef.current;
    if (!row) return;
    let timer = 0;
    const onWheel = (event: globalThis.WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      const before = row.scrollLeft;
      row.style.scrollSnapType = "none";
      row.scrollLeft = before + event.deltaX;
      if (row.scrollLeft !== before) event.preventDefault();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { row.style.scrollSnapType = ""; }, 150);
    };
    row.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      row.removeEventListener("wheel", onWheel);
      window.clearTimeout(timer);
    };
  }, []);
  // On a touch screen the buttons stay, at 44 px: a swipe inside the popup may be held by the dialog's
  // scroll lock, and the buttons reach every tile either way.
  const arrow = "flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent pointer-coarse:size-11";
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-col gap-1">
      <div className="flex min-h-6 items-center gap-1 px-1">
        <div aria-hidden className="min-w-0 flex-1 text-xs font-medium break-keep text-muted-foreground [overflow-wrap:anywhere]">{label}</div>
        {ends.start && ends.end ? null : (
          <>
            <button type="button" tabIndex={-1} aria-label={t("Scroll left")} title={t("Scroll left")} disabled={ends.start} onClick={() => page(-1)} className={arrow}>
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <button type="button" tabIndex={-1} aria-label={t("Scroll right")} title={t("Scroll right")} disabled={ends.end} onClick={() => page(1)} className={arrow}>
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </>
        )}
      </div>
      <div
        ref={rowRef}
        onScroll={measure}
        className="scrollbar-sleek flex min-w-0 snap-x snap-mandatory scroll-px-1.5 gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain p-1.5"
      >
        {children}
      </div>
    </div>
  );
}

/**
 * The picture as a button: a click opens the picker in a popover. `new` is the New bot dialog's big tile
 * with its pencil badge; `settings` is the settings card's small picture with a pencil on hover.
 */
export function PictureButton({ value, onPick, variant, disabled = false, label }: {
  value: PictureChoice;
  onPick: (next: PictureChoice) => void;
  variant: "new" | "settings";
  disabled?: boolean;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const src = mascotSrc(botMascot({ id: "", avatar: value.avatar }));
  const isNew = variant === "new";
  return (
    <Popover open={open && !disabled} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={label}
          className={cn(
            "group/picture relative shrink-0 cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default",
            isNew ? "size-16 rounded-[18px] focus-visible:ring-offset-2 focus-visible:ring-offset-background" : "size-8 rounded-lg pointer-coarse:size-11",
          )}
        >
          {isNew ? (
            <BotAvatarTile src={src} fallback="" className="size-16 rounded-[inherit] shadow-[0_0_0_3px_var(--dialog-surface)] transition-[filter] group-hover/picture:brightness-95" />
          ) : (
            <BotAvatarTile src={src} fallback="" className="size-8 rounded-lg text-sm pointer-coarse:size-11" />
          )}
          {isNew ? (
            <span aria-hidden className="absolute -right-1.5 -bottom-1.5 flex size-[22px] items-center justify-center rounded-full border border-border bg-popover text-muted-foreground shadow-[0_0_0_2px_var(--dialog-surface)] transition-colors group-hover/picture:text-foreground group-aria-expanded/picture:text-foreground">
              <Pencil className="size-3" />
            </span>
          ) : disabled ? null : (
            <>
              <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-[inherit] bg-black/55 text-white opacity-0 transition-opacity group-hover/picture:opacity-100 group-focus-visible/picture:opacity-100 group-aria-expanded/picture:opacity-100 pointer-coarse:hidden">
                <Pencil className="size-1/2 max-h-4 max-w-4" />
              </span>
              {/* A touch screen has no hover to show the pencil: a small corner badge, as on the New bot picture, keeps the picture in view. */}
              <span aria-hidden className="pointer-events-none absolute -right-1 -bottom-1 hidden size-4 items-center justify-center rounded-full border border-border bg-popover text-muted-foreground pointer-coarse:flex">
                <Pencil className="size-2.5" />
              </span>
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={16} wheelScroll className="flex max-h-(--radix-popover-content-available-height) w-[min(20rem,var(--radix-popover-content-available-width))] flex-col">
        <div className="scrollbar-sleek min-h-0 scroll-py-3 overflow-x-hidden overflow-y-auto overscroll-contain p-3">
          <PictureChoices value={value} onPick={onPick} />
        </div>
      </PopoverContent>
    </Popover>
  );
}
