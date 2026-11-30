import { AppearanceMore, AppearancePanel, FontFamilyField, FontPreview } from "./AppearancePanel.tsx";
import { AndroidPanel } from "./AndroidPanel.tsx";
import { PRODUCT_LABEL } from "../../shared/product.ts";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Bell, ChevronDown, ChevronUp, Download, Eye, EyeOff, Gauge, Info, Keyboard, Laptop, MessageSquare, Mic, Minus, Monitor, Palette, PenLine, Plus, RefreshCw, Search, Smartphone, Star, TabletSmartphone, X, Zap } from "lucide-react";

import "./SettingsDialog.css";

import type { AppActions } from "../lib/actions.ts";
import { useInstallPrompt } from "../lib/install.ts";
import { SHORTCUTS, formatKeys, shortcutKeys, shortcutConflict } from "../lib/shortcuts.ts";
import { CHAT_FONT_MAX, CHAT_FONT_MIN, chatFontSize, DEFAULT_SETTINGS, QUICK_REPLIES_MAX, QUICK_REPLY_MAX_CHARS, TERMINAL_FONT_MAX, TERMINAL_FONT_MIN, TERMINAL_WHEEL_SPEED_MAX, TERMINAL_WHEEL_SPEED_MIN, useSettings, forgetPaneViews } from "../lib/settings.ts";
import { LANGUAGE_NAMES, LANGUAGE_SETTINGS, useT } from "../lib/i18n.ts";
import { useModalFocus } from "../lib/modalFocus.ts";
import { queryWords, rowMatches, sectionMatches } from "../lib/settingsSearch.ts";
import type { UpdatesModel } from "../lib/updates.ts";
import type { MachineSettings } from "../../shared/machines.ts";
import { fetchRemoteAccess, fetchVoiceStatus, machineRequest, saveVoiceConfig } from "../lib/api.ts";
import { isLoopbackHost, phonePlan } from "../lib/phone.ts";
import type { HealthAuth, ProviderUsage, RemoteAccess } from "../../shared/protocol.ts";
import type { VoiceStatus } from "../../shared/voice.ts";
import { VOICE_CONFIG_EVENT } from "../lib/voice.ts";
import { moveInOrder, orderProviders, PROVIDER_MARK, PROVIDER_NAME, usageName, useUsage } from "../lib/usage.ts";
import { AgentMark } from "./AgentMark.tsx";
import { DevicesPanel } from "./DevicesPanel.tsx";
import { PhonePanel } from "./PhonePanel.tsx";
import { PushTestControls } from "./PushTestControls.tsx";
import { HerdrUpdateControls, UpdateControls } from "./UpdateControls.tsx";

export interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  actions: AppActions;
  updates: UpdatesModel;
  /** how this browser got in, from the last health check */
  auth: HealthAuth | null;
  onEnableNotifications: () => Promise<boolean>;
  /** turns this device's alerts off, as the header bell does; Settings → Alerts shows its on/off switch only with it */
  onDisableNotifications?: () => Promise<void>;
  /** the section to open at (its nav id, such as "remote"); the first one when absent */
  section?: string;
}

function Toggle({ checked, label, onChange }: { checked: boolean; label: string; onChange: (checked: boolean) => void }) {
  return (
    <button type="button" className="settings-toggle" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}>
      <span className="settings-toggle-thumb" />
    </button>
  );
}

function compactKeys(keys: readonly string[]): string {
  return formatKeys(keys).map((key) => ({ Shift: "⇧", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" }[key] ?? (key.length === 1 ? key.toUpperCase() : key))).join("+");
}

/**
 * The accounts the plan meters know, in the strip's order, as one compact card: each row names the
 * account and carries its move up / move down and show / hide controls.
 */
function UsageAccounts({ providers }: { providers: readonly ProviderUsage[] }) {
  const { settings, update } = useSettings();
  const t = useT();
  const ordered = orderProviders(providers, settings.usageOrder);
  const keys = ordered.map((usage) => usage.key);
  const move = (key: string, by: -1 | 1) => update({ usageOrder: moveInOrder(keys, settings.usageOrder, key, by) });
  return (
    <div className="usage-accounts">
      <div className="usage-accounts-head">
        <span id="usage-accounts-title">{t("Accounts")}</span>
        {settings.usageOrder.length > 0 && (
          <button type="button" className="usage-accounts-reset" onClick={() => update({ usageOrder: [] })}>{t("Nearest limit first")}</button>
        )}
      </div>
      <ol aria-labelledby="usage-accounts-title">
        {ordered.map((usage, index) => {
          const name = usageName(usage);
          const hidden = settings.usageHidden.includes(usage.key);
          return (
            <li key={usage.key} className={`usage-accounts-row${hidden ? " is-hidden" : ""}`}>
              <AgentMark agent={PROVIDER_MARK[usage.id]} size={16} />
              <span className="usage-accounts-name">{PROVIDER_NAME[usage.id]}</span>
              <span className="usage-accounts-account" title={usage.account ?? undefined}>{usage.account}</span>
              <span className="usage-accounts-actions">
                <button type="button" className="icon-button" aria-label={t("Move {name} up", { name })} title={t("Move {name} up", { name })} disabled={index === 0} onClick={() => move(usage.key, -1)}><ChevronUp aria-hidden="true" /></button>
                <button type="button" className="icon-button" aria-label={t("Move {name} down", { name })} title={t("Move {name} down", { name })} disabled={index === ordered.length - 1} onClick={() => move(usage.key, 1)}><ChevronDown aria-hidden="true" /></button>
                <button
                  type="button"
                  className="icon-button usage-accounts-visibility"
                  role="switch"
                  aria-checked={!hidden}
                  aria-label={t("Show {name}", { name })}
                  title={t("Show {name}", { name })}
                  onClick={() => update({ usageHidden: hidden ? settings.usageHidden.filter((key) => key !== usage.key) : [...settings.usageHidden, usage.key] })}
                >
                  {hidden ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </button>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** A row the search can find: a settings row, a shortcut, a labeled appearance field. */
const SEARCH_UNITS = ".settings-row, .settings-shortcuts tr, .appearance-panel > label";
const SEARCH_HIDDEN = "settings-search-hidden";

function searchText(unit: Element): string {
  const parts = unit.querySelectorAll(".settings-label, .settings-description, th, label");
  return parts.length > 0 ? [...parts].map((part) => part.textContent ?? "").join(" ") : unit.textContent ?? "";
}

/** Hide every child of `container` that neither is nor holds a match; the section title stays. */
function hideOutside(container: Element, matches: readonly Element[]): void {
  for (const child of container.children) {
    if (child.tagName === "H3" && child.parentElement?.classList.contains("settings-section")) continue;
    if (matches.includes(child)) continue;
    if (matches.some((match) => child.contains(match))) hideOutside(child, matches);
    else child.classList.add(SEARCH_HIDDEN);
  }
}

/**
 * Filter the settings in place. The query's words may come in any order (see settingsSearch.ts).
 * A section whose title and keywords hold them all stays whole; the keywords name what a section
 * holds but no row says (a QR code, a pairing code, ADB). Otherwise each row matches on its own
 * text with its section's title and keywords. Answers the number of matches, or -1 when the
 * query is empty.
 */
function applySettingsSearch(root: HTMLElement, query: string): number {
  for (const hidden of root.querySelectorAll(`.${SEARCH_HIDDEN}`)) hidden.classList.remove(SEARCH_HIDDEN);
  const words = queryWords(query);
  if (words.length === 0) return -1;
  let total = 0;
  for (const section of root.querySelectorAll<HTMLElement>(".settings-section")) {
    const info = {
      title: section.querySelector(":scope > h3")?.textContent ?? "",
      keywords: section.closest<HTMLElement>("[data-keywords]")?.dataset.keywords ?? "",
    };
    if (sectionMatches(info, words)) { total += 1; continue; }
    const matches = [...section.querySelectorAll(SEARCH_UNITS)].filter((unit) => rowMatches(searchText(unit), info, words));
    if (matches.length === 0) { section.classList.add(SEARCH_HIDDEN); continue; }
    total += matches.length;
    hideOutside(section, matches);
  }
  for (const group of root.querySelectorAll<HTMLElement>("[data-nav]:not(.settings-section)")) {
    if (!group.querySelector(`.settings-section:not(.${SEARCH_HIDDEN})`)) group.classList.add(SEARCH_HIDDEN);
  }
  return total;
}

interface NavItem { id: string; label: string; icon: LucideIcon }

export function SettingsDialog({ open, onClose, actions, updates, auth, onEnableNotifications, onDisableNotifications, section }: SettingsDialogProps) {
  const { settings, update } = useSettings();
  // the accounts to order and hide: the same report the meters show, from the server's cache
  const usage = useUsage(open && settings.showUsage);
  const t = useT();
  const installPrompt = useInstallPrompt();
  const firstControlRef = useRef<HTMLButtonElement>(null);
  // server-side: the web server updates PC bridges, so it keeps this choice
  const [pcSettings, setPcSettings] = useState<MachineSettings | null>(null);
  const [pcSettingsError, setPcSettingsError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    machineRequest<MachineSettings>("/settings").then(setPcSettings, () => setPcSettings(null));
  }, [open]);
  // Settings → Phone asks the server what Tailscale on its PC already serves
  const [access, setAccess] = useState<RemoteAccess | null | undefined>(undefined);
  const loadAccess = useCallback(() => {
    setAccess(undefined);
    fetchRemoteAccess().then(setAccess, () => setAccess(null));
  }, []);
  useEffect(() => { if (open) loadAccess(); }, [open, loadAccess]);
  const plan = phonePlan({ protocol: window.location.protocol, hostname: window.location.hostname, origin: window.location.origin, secure: window.isSecureContext }, access ?? null);
  // where a phone can open this app now, for the pairing QR code: the served address, else this one when it is not loopback
  const pairUrl = plan.kind === "here" || plan.kind === "served" ? plan.url : isLoopbackHost(window.location.hostname) ? null : window.location.origin;

  // Voice input: the server only says whether it holds a key; the key typed here is never kept past a save
  const [voice, setVoice] = useState<VoiceStatus | null>(null);
  const [voiceKey, setVoiceKey] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  // which server the key belongs to; Fish Audio is asked in its own shape by the server
  const [voiceFish, setVoiceFish] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  useEffect(() => {
    if (open) fetchVoiceStatus().then((status) => { setVoice(status); setVoiceFish(status.base_url.includes("api.fish.audio")); }, () => setVoice(null));
  }, [open]);
  /** ask now, so the first dictation does not stop at the browser's permission prompt */
  const toggleVoiceInput = async (voiceInput: boolean) => {
    update({ voiceInput });
    setMicDenied(false);
    if (!voiceInput || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return;
    try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((track) => track.stop()); }
    catch { setMicDenied(true); }
  };
  const changeVoiceKey = async (api_key: string | null, gemini = false) => {
    setVoiceBusy(true);
    try {
      // the save answers the new status itself: no second request that could fail after it
      const saved = await saveVoiceConfig(gemini ? { gemini_api_key: api_key } : api_key === null ? { api_key } : { api_key, base_url: voiceFish ? "https://api.fish.audio/v1" : "https://api.openai.com/v1" });
      if (gemini) setGeminiKey(""); else setVoiceKey("");
      setVoiceError(null);
      setVoice(saved);
      window.dispatchEvent(new Event(VOICE_CONFIG_EVENT));
    } catch (e) { setVoiceError(e instanceof Error ? e.message : String(e)); }
    finally { setVoiceBusy(false); }
  };

  const updatePcSettings = async (patch: Partial<MachineSettings>) => {
    try { setPcSettings(await machineRequest<MachineSettings>("/settings", "PATCH", patch)); setPcSettingsError(null); }
    catch (e) { setPcSettingsError(e instanceof Error ? e.message : String(e)); }
  };

  const searchRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const navListRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [matchCount, setMatchCount] = useState(-1);
  // Tab stays in the dialog, Escape closes it (not while an IME composes), and the opener gets the focus back
  useModalFocus(dialogRef, { open, onClose });

  // first what a phone needs (alerts, opening and pairing), then look and text, the rest by how often it is used
  const navGroups: { label: string; items: NavItem[] }[] = [
    { label: t("Alerts and phone"), items: [
      { id: "alerts", label: t("Alerts"), icon: Bell },
      { id: "phone", label: t("Open on your phone"), icon: Smartphone },
      { id: "devices", label: t("Paired devices"), icon: Laptop },
    ] },
    { label: t("Look and text"), items: [
      { id: "appearance", label: t("Appearance"), icon: Palette },
      { id: "chat", label: t("Chat"), icon: MessageSquare },
    ] },
    { label: t("Conversation"), items: [
      { id: "composer", label: t("Composer"), icon: PenLine },
      { id: "quick-replies", label: t("Quick replies"), icon: Zap },
      { id: "voice", label: t("Voice input"), icon: Mic },
    ] },
    { label: t("Connections"), items: [
      { id: "remote", label: t("Remote PCs"), icon: Monitor },
      { id: "android", label: t("Android screen mirroring"), icon: TabletSmartphone },
    ] },
    { label: t("Application"), items: [
      { id: "usage", label: t("Subscription usage"), icon: Gauge },
      { id: "shortcuts", label: t("Shortcuts"), icon: Keyboard },
      { id: "install", label: t("Install"), icon: Download },
      { id: "updates", label: t("Updates"), icon: RefreshCw },
      { id: "about", label: t("About"), icon: Info },
    ] },
  ];
  const firstSection = navGroups[0]!.items[0]!.id;
  const [activeSection, setActiveSection] = useState(firstSection);

  // Android polls its devices and opens a relay socket: it starts once its section comes into
  // view (or is asked for), not whenever Settings opens for something else
  const androidAsked = section === "android" || new URLSearchParams(window.location.search).get("panel") === "android";
  const [androidSeen, setAndroidSeen] = useState(androidAsked);
  useEffect(() => {
    if (!open) { setAndroidSeen(false); return; }
    if (androidAsked) { setAndroidSeen(true); return; }
    const target = bodyRef.current?.querySelector('[data-nav="android"]');
    if (!target || typeof IntersectionObserver !== "function") { setAndroidSeen(true); return; }
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) setAndroidSeen(true); }, { root: bodyRef.current });
    observer.observe(target);
    return () => observer.disconnect();
  }, [open, androidAsked]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveSection(section ?? firstSection);
    // opened at a section (Fleet's connection settings): go there, and again once the sections
    // above it have loaded what they read on open (devices, usage), which pushes it down
    const toSection = () => bodyRef.current?.querySelector(`[data-nav="${section}"]`)?.scrollIntoView({ block: "start" });
    const settled = section ? window.setTimeout(toSection, 400) : undefined;
    if (section) window.requestAnimationFrame(toSection);
    // a touch screen would raise its keyboard for the search field: the first section takes focus there
    if (window.matchMedia?.("(pointer: fine)").matches) searchRef.current?.focus();
    else firstControlRef.current?.focus();
    return () => window.clearTimeout(settled);
  }, [open, section, firstSection]);

  // on a phone the sections are a row of chips wider than the screen: keep the current one in
  // view, set directly so no ancestor scrolls and reduced motion needs nothing
  useEffect(() => {
    const list = navListRef.current;
    const item = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !item || list.scrollWidth <= list.clientWidth) return;
    const left = item.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft || left + item.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollLeft = Math.max(0, left - (list.clientWidth - item.offsetWidth) / 2);
    }
  }, [activeSection, open]);

  // the search hides rows in place, so the controls and their state stay as they are; every render re-applies it
  useLayoutEffect(() => {
    if (!bodyRef.current) return;
    setMatchCount(applySettingsSearch(bodyRef.current, query));
  });

  /**
   * The section in the upper third of the pane leads the nav; at the end of the pane, the last
   * one. A line just under the top would mark the section above a short heading as current.
   */
  const followScroll = (): void => {
    const body = bodyRef.current;
    if (!body || query.trim()) return;
    const sections = [...body.querySelectorAll<HTMLElement>("[data-nav]")];
    const top = body.getBoundingClientRect().top + body.clientHeight * 0.3;
    const atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 2;
    const current = atEnd ? sections.at(-1) : sections.filter((section) => section.getBoundingClientRect().top <= top).at(-1) ?? sections[0];
    if (current?.dataset.nav && current.dataset.nav !== activeSection) setActiveSection(current.dataset.nav);
  };

  const goToSection = (id: string): void => {
    setActiveSection(id);
    if (query) setQuery("");
    // after the search clears, the section is back in the layout
    window.requestAnimationFrame(() => {
      bodyRef.current?.querySelector(`[data-nav="${id}"]`)?.scrollIntoView({ block: "start" });
    });
  };

  if (!open) return null;

  const searching = query.trim() !== "";

  return (
    <div className="modal-scrim" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section ref={dialogRef} className="modal settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <header className="modal-header">
          <h2 className="modal-title" id="settings-title">{t("Settings")}</h2>
          <button type="button" className="icon-button" aria-label={t("Close settings")} onClick={onClose}><X /></button>
        </header>
        <div className={`settings-layout${searching ? " is-searching" : ""}`}>
          <nav className="settings-nav" aria-label={t("Settings sections")}>
            <div className="settings-search">
              <Search aria-hidden="true" />
              <input
                ref={searchRef}
                className="input settings-search-input"
                type="search"
                value={query}
                placeholder={t("Search settings")}
                aria-label={t("Search settings")}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="settings-nav-list" ref={navListRef}>
              {navGroups.map((group, groupIndex) => (
                <div key={group.label} className="settings-nav-group">
                  <p className="settings-nav-heading">{group.label}</p>
                  {group.items.map((item, itemIndex) => {
                    const Icon = item.icon;
                    const current = !searching && activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        ref={groupIndex === 0 && itemIndex === 0 ? firstControlRef : undefined}
                        type="button"
                        className="settings-nav-item"
                        aria-current={current ? "true" : undefined}
                        onClick={() => goToSection(item.id)}
                      >
                        <Icon aria-hidden="true" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </nav>
          <div className="modal-body settings-body" ref={bodyRef} onScroll={followScroll}>
            <section className="settings-section" data-keywords={t("notifications push bell test on off")} data-nav="alerts">
              <h3>{t("Alerts")}</h3>
              <p className="settings-description">{t("Alerts come to this device. Each waits a moment first; when you answer at the PC meanwhile, none comes.")}</p>
              <div className="settings-card">
                <PushTestControls onEnable={onEnableNotifications} onDisable={onDisableNotifications}>
                  <div className="settings-row">
                    <div><span className="settings-label">{t("Needs input")}</span><span className="settings-description">{t("An agent waits for an answer or a permission")}</span></div>
                    <Toggle label={t("Needs input")} checked={settings.alertInput} onChange={(alertInput) => update({ alertInput })} />
                  </div>
                  <div className="settings-row">
                    <div><span className="settings-label">{t("Finished")}</span><span className="settings-description">{t("Long turns: only work that took a minute or more")}</span></div>
                    <div className="segmented" aria-label={t("Finished")}>
                      {(["off", "long", "always"] as const).map((alertDone) => (
                        <button key={alertDone} type="button" aria-pressed={settings.alertDone === alertDone} onClick={() => update({ alertDone })}>
                          {t(alertDone === "off" ? "Off" : alertDone === "long" ? "Long turns" : "Every turn")}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="settings-row">
                    <div><span className="settings-label">{t("In the app")}</span><span className="settings-description">{t("While the app is open, these drop in from the top of the screen at once. Tap one to open its pane.")}</span></div>
                    <Toggle label={t("In the app")} checked={settings.alertInApp} onChange={(alertInApp) => update({ alertInApp })} />
                  </div>
                </PushTestControls>
              </div>
            </section>

            <section className="settings-section" data-keywords={t("phone address QR Tailscale HTTPS screen")} data-nav="phone">
              <h3>{t("Open on your phone")}</h3>
              <div className="settings-card settings-card-block">
                <PhonePanel plan={plan} loading={access === undefined} onRefresh={loadAccess} onPairDevice={() => goToSection("devices")} />
              </div>
              <div className="settings-card">
                <div className="settings-row">
                  <div><span className="settings-label">{t("Keep screen on")}</span><span className="settings-description">{t("While a terminal or chat pane is open. Requires HTTPS or localhost and a supported browser.")}</span></div>
                  <Toggle label={t("Keep screen on")} checked={settings.keepScreenOn} onChange={(keepScreenOn) => update({ keepScreenOn })} />
                </div>
              </div>
            </section>

            <section className="settings-section" data-keywords={t("pair pairing code QR revoke rename device")} data-nav="devices">
              <h3>{t("Paired devices")}</h3>
              <div className="settings-card settings-card-block">
                <DevicesPanel pairUrl={pairUrl} auth={auth} />
              </div>
            </section>

            <section className="settings-section" data-keywords={t("theme color dark light export import reset license herdr-web")} data-nav="appearance">
              <h3>{t("Appearance")}</h3>
              <div className="settings-card">
                <div className="settings-row">
                  <div><span className="settings-label">{t("Theme")}</span><span className="settings-description">{t("Choose the app color scheme")}</span></div>
                  <div className="segmented" aria-label={t("Theme")}>
                    {(["dark", "light", "system"] as const).map((theme) => (
                      <button key={theme} type="button" aria-pressed={settings.theme === theme} onClick={() => update({ theme })}>
                        {t(theme === "dark" ? "Dark" : theme === "light" ? "Light" : "System")}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="settings-card-inset">
                  <AppearancePanel />
                </div>
                <div className="settings-row">
                  {/* a preset brings its own colors: the TermWeave family choice only applies to the TermWeave theme */}
                  <div><span className="settings-label">{t("Colors")}</span><span className="settings-description">{settings.appearancePreset === "default" ? t("Accent color family for the TermWeave theme") : t("Used with the TermWeave theme only")}</span></div>
                  <div className="segmented" aria-label={t("Colors")}>
                    {(["amber", "report", "charcoal"] as const).map((palette) => (
                      <button key={palette} type="button" aria-pressed={settings.palette === palette} disabled={settings.appearancePreset !== "default"} onClick={() => update({ palette })}>
                        {t(palette === "report" ? "Dark report" : palette === "amber" ? "Amber" : "Charcoal")}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <h4 className="settings-subheading">{t("Text")}</h4>
              <div className="settings-card">
                <div className="settings-row">
                  <div><span className="settings-label">{t("Terminal font size")}</span><span className="settings-description">{t("Applied to every terminal pane")}</span></div>
                  <div className="settings-stepper" aria-label={t("Terminal font size")}>
                    <button type="button" className="icon-button" aria-label={t("Decrease terminal font size")} disabled={settings.terminalFontSize <= TERMINAL_FONT_MIN} onClick={() => update({ terminalFontSize: settings.terminalFontSize - 1 })}><Minus /></button>
                    <output aria-live="polite">{settings.terminalFontSize}px</output>
                    <button type="button" className="icon-button" aria-label={t("Increase terminal font size")} disabled={settings.terminalFontSize >= TERMINAL_FONT_MAX} onClick={() => update({ terminalFontSize: settings.terminalFontSize + 1 })}><Plus /></button>
                  </div>
                </div>
                <div className="settings-row">
                  <div><span className="settings-label">{t("Chat font size")}</span><span className="settings-description">{t("Messages, code and prompt cards in the chat view")}</span></div>
                  <div className="settings-stepper" aria-label={t("Chat font size")}>
                    <button type="button" className="icon-button" aria-label={t("Decrease chat font size")} disabled={chatFontSize(settings) <= CHAT_FONT_MIN} onClick={() => update({ chatFontSize: chatFontSize(settings) - 1 })}><Minus /></button>
                    <output aria-live="polite">{chatFontSize(settings)}px</output>
                    <button type="button" className="icon-button" aria-label={t("Increase chat font size")} disabled={chatFontSize(settings) >= CHAT_FONT_MAX} onClick={() => update({ chatFontSize: chatFontSize(settings) + 1 })}><Plus /></button>
                  </div>
                </div>
                <div className="settings-row">
                  <div><span className="settings-label">{t("Interface font")}</span><span className="settings-description">{t("Menus, labels and buttons")}</span></div>
                  <FontFamilyField fontKey="uiFontFamily" label={t("Interface font")} customLabel={t("Custom interface font")} />
                </div>
                <div className="settings-row">
                  <div><span className="settings-label">{t("Terminal font")}</span><span className="settings-description">{t("Comma-separated, tried in order. A font this device does not have falls back to the default.")}</span></div>
                  <FontFamilyField fontKey="terminalFontFamily" label={t("Terminal font")} customLabel={t("Custom terminal font")} />
                </div>
                <div className="settings-row">
                  <div><span className="settings-label">{t("Chat font")}</span><span className="settings-description">{t("Message text; code stays monospace. Comma-separated, tried in order. A font this device does not have falls back to the default.")}</span></div>
                  <FontFamilyField fontKey="chatFontFamily" label={t("Chat font")} customLabel={t("Custom chat font")} />
                </div>
                <FontPreview />
              </div>
              <h4 className="settings-subheading">{t("Interface")}</h4>
              <div className="settings-card">
                <div className="settings-row">
                  <div><span className="settings-label">{t("Density")}</span><span className="settings-description">{t("Adjust spacing throughout the interface")}</span></div>
                  <div className="segmented" aria-label={t("Density")}>
                    {(["comfortable", "compact"] as const).map((density) => (
                      <button key={density} type="button" aria-pressed={settings.density === density} onClick={() => update({ density })}>
                        {t(density === "compact" ? "Compact" : "Comfortable")}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="settings-row">
                  <div><span className="settings-label">{t("Language")}</span><span className="settings-description">{t("Follows the browser unless you choose one")}</span></div>
                  <div className="segmented" aria-label={t("Language")}>
                    {LANGUAGE_SETTINGS.map((language) => (
                      <button key={language} type="button" aria-pressed={settings.language === language} onClick={() => update({ language })}>
                        {language === "system" ? t("System") : LANGUAGE_NAMES[language]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="settings-row">
                  <div><span className="settings-label">{t("Sidebar grouping")}</span><span className="settings-description">{t("Group sessions by workspace or by full folder path on each PC")}</span></div>
                  <div className="segmented" aria-label={t("Sidebar grouping")}>
                    {(["workspace", "directory"] as const).map((grouping) => (
                      <button key={grouping} type="button" aria-pressed={settings.sidebarGrouping === grouping} onClick={() => update({ sidebarGrouping: grouping })}>
                        {t(grouping === "workspace" ? "By workspace" : "By folder")}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="settings-row">
                  <div><span className="settings-label">{t("Highlight the current workspace")}</span><span className="settings-description">{t("Ring the open workspace in the sidebar, mark it Current, and show its name as a pill above the terminal")}</span></div>
                  <Toggle label={t("Highlight the current workspace")} checked={settings.focusHighlight} onChange={(focusHighlight) => update({ focusHighlight })} />
                </div>
              </div>
              <h4 className="settings-subheading">{t("Terminal")}</h4>
              <div className="settings-card">
                <div className="settings-row">
                  <div><span className="settings-label">{t("Bionic reading")}</span><span className="settings-description">{t("In live terminal output, draw the start of each word bold and the rest dim, Korean included. Only the display changes; copied text stays the same.")}</span></div>
                  <Toggle label={t("Bionic reading")} checked={settings.bionicReading} onChange={(bionicReading) => update({ bionicReading })} />
                </div>
                {settings.bionicReading && <>
                  <div className="settings-row">
                    <div><span className="settings-label">{t("Bold part")}</span><span className="settings-description">{t("How much of each word is drawn bold. Applies to text printed from now on.")}</span></div>
                    <div className="segmented" aria-label={t("Bold part")}>
                      {(["short", "medium", "long"] as const).map((bionicBold) => (
                        <button key={bionicBold} type="button" aria-pressed={settings.bionicBold === bionicBold} onClick={() => update({ bionicBold })}>
                          {t(bionicBold === "short" ? "Short" : bionicBold === "medium" ? "Medium" : "Long")}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="settings-row">
                    <div><span className="settings-label">{t("Fade")}</span><span className="settings-description">{t("How far the rest of each word fades")}</span></div>
                    <div className="segmented" aria-label={t("Fade")}>
                      {(["subtle", "medium", "strong"] as const).map((bionicFade) => (
                        <button key={bionicFade} type="button" aria-pressed={settings.bionicFade === bionicFade} onClick={() => update({ bionicFade })}>
                          {t(bionicFade === "subtle" ? "Subtle" : bionicFade === "medium" ? "Medium" : "Strong")}
                        </button>
                      ))}
                    </div>
                  </div>
                </>}
                <div className="settings-row">
                  <div><span className="settings-label">{t("Wheel scroll speed")}</span><span className="settings-description">{t("How far one turn of the wheel scrolls the terminal")}</span></div>
                  <div className="settings-stepper" aria-label={t("Wheel scroll speed")}>
                    <button type="button" className="icon-button" aria-label={t("Slower wheel scrolling")} disabled={settings.terminalWheelSpeed <= TERMINAL_WHEEL_SPEED_MIN} onClick={() => update({ terminalWheelSpeed: settings.terminalWheelSpeed - 1 })}><Minus /></button>
                    <output aria-live="polite">{settings.terminalWheelSpeed}×</output>
                    <button type="button" className="icon-button" aria-label={t("Faster wheel scrolling")} disabled={settings.terminalWheelSpeed >= TERMINAL_WHEEL_SPEED_MAX} onClick={() => update({ terminalWheelSpeed: settings.terminalWheelSpeed + 1 })}><Plus /></button>
                  </div>
                </div>
                <div className="settings-row">
                  <div><label className="settings-label" htmlFor="terminal-input-mode">{t("Terminal input mode")}</label></div>
                  <select id="terminal-input-mode" className="input settings-select" value={settings.terminalInputMode} onChange={(event) => update({ terminalInputMode: event.target.value as "auto" | "line" | "direct" })}>
                    <option value="auto">{t("Automatic")}</option><option value="line">{t("Input line")}</option><option value="direct">{t("Direct typing")}</option>
                  </select>
                </div>
              </div>
              <AppearanceMore />
            </section>

            <section className="settings-section" data-keywords={t("chat conversation thinking reasoning")} data-nav="chat">
              <h3>{t("Chat")}</h3>
              <div className="settings-card">
                <div className="settings-row">
                  <div><span className="settings-label">{t("Panes open in")}</span><span className="settings-description">{t("Terminal opens first on every screen. Choose Chat for the conversation view. Each pane remembers your explicit choice.")}</span></div>
                  <div className="segmented" aria-label={t("Panes open in")}>
                    {(["terminal", "chat"] as const).map((defaultView) => (
                      <button key={defaultView} type="button" aria-pressed={settings.defaultView === defaultView} onClick={() => {
                        if (settings.defaultView === defaultView) return;
                        // one choice for every pane: what each one remembered gives way to it
                        forgetPaneViews();
                        update({ defaultView });
                      }}>
                        {t(defaultView === "chat" ? "Chat" : "Terminal")}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="settings-row">
                  <div><span className="settings-label">{t("Show thinking")}</span><span className="settings-description">{t("Include the agent's reasoning blocks")}</span></div>
                  <Toggle label={t("Show thinking")} checked={settings.showThinking} onChange={(showThinking) => update({ showThinking })} />
                </div>
              </div>
              <p className="settings-hint">{t("Chat text size and font are under Appearance → Text.")}</p>
            </section>

            <section className="settings-section" data-keywords={t("message box Enter send suggestion")} data-nav="composer">
              <h3>{t("Composer")}</h3>
              <div className="settings-card">
                <div className="settings-row">
                  <div><span className="settings-label">{t("Enter sends")}</span><span className="settings-description">{t("When off, Mod+Enter sends")}</span></div>
                  <Toggle label={t("Enter sends")} checked={settings.enterSends} onChange={(enterSends) => update({ enterSends })} />
                </div>
                <div className="settings-row">
                  <div><span className="settings-label">{t("Suggestion chip")}</span><span className="settings-description">{t("On a touch screen, a chip above the message box puts the prompt Claude Code suggests next into the box. With a keyboard, Tab does it.")}</span></div>
                  <Toggle label={t("Suggestion chip")} checked={settings.showSuggestionChip} onChange={(showSuggestionChip) => update({ showSuggestionChip })} />
                </div>
              </div>
            </section>

            <section className="settings-section" data-keywords={t("quick reply one-tap messages")} data-nav="quick-replies">
              <h3>{t("Quick replies")}</h3>
              <div className="settings-card">
                <div className="settings-row">
                  <div><span className="settings-label">{t("Show above the message box")}</span><span className="settings-description">{t("One-tap messages above the message box, on this device. Each is sent as if typed: queued while the agent works, an answer when a question is open.")}</span></div>
                  <Toggle label={t("Show above the message box")} checked={settings.showQuickReplies} onChange={(showQuickReplies) => update({ showQuickReplies })} />
                </div>
              </div>
              <div className="settings-card settings-card-block">
                <ol className="quick-replies-list">
                  {settings.quickReplies.map((reply, index) => (
                    <li key={index}>
                      <input
                        className="input"
                        value={reply}
                        maxLength={QUICK_REPLY_MAX_CHARS}
                        aria-label={t("Quick reply {number}", { number: index + 1 })}
                        spellCheck={false}
                        autoCapitalize="off"
                        autoCorrect="off"
                        onChange={(event) => update({ quickReplies: settings.quickReplies.map((current, at) => at === index ? event.target.value : current) })}
                      />
                      <button type="button" className="icon-button" aria-label={t("Remove quick reply {number}", { number: index + 1 })} onClick={() => update({ quickReplies: settings.quickReplies.filter((_, at) => at !== index) })}>
                        <X aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ol>
                <div className="phone-actions">
                  <button type="button" className="btn" disabled={settings.quickReplies.length >= QUICK_REPLIES_MAX} onClick={() => update({ quickReplies: [...settings.quickReplies, ""] })}><Plus aria-hidden="true" />{t("Add reply")}</button>
                  <button type="button" className="btn btn-ghost" onClick={() => update({ quickReplies: [...DEFAULT_SETTINGS.quickReplies] })}>{t("Restore defaults")}</button>
                </div>
              </div>
            </section>

            <section className="settings-section voice-settings" data-keywords={t("voice microphone dictation speech OpenAI key")} data-nav="voice">
              <h3>{t("Voice input")}</h3>
              <div className="voice-group">
                <h4 className="voice-group-title">{t("Microphone")}</h4>
                <div className="voice-group-body">
                  <div className="settings-row">
                    <div><span className="settings-label">{t("Microphone button")}</span><span className="settings-description">{t("In the chat composer and the terminal input line")}</span></div>
                    <Toggle label={t("Microphone button")} checked={settings.voiceInput} onChange={(voiceInput) => void toggleVoiceInput(voiceInput)} />
                  </div>
                  {settings.voiceInput && !window.isSecureContext && <p className="settings-hint voice-error">{t("Voice input needs HTTPS")}</p>}
                  {settings.voiceInput && window.isSecureContext && micDenied && <p className="settings-hint voice-error">{t("Microphone permission was denied")}</p>}
                </div>
              </div>

              <div className="voice-group">
                <h4 className="voice-group-title">{t("OpenAI API key")}</h4>
                <div className="voice-group-body">
                  {voice && (
                    <p className="settings-hint voice-status">
                      {voice.configured ? t(voice.source === "env" ? "OpenAI key set by HERDR_WEB_OPENAI_API_KEY" : "OpenAI key saved on this PC") : t("No OpenAI key: the browser's speech recognition is used")}
                    </p>
                  )}
                  {voice && voice.source !== "env" && (
                    <form className="voice-key" onSubmit={(event) => { event.preventDefault(); if (voiceKey.trim()) void changeVoiceKey(voiceKey.trim()); }}>
                      <select className="input voice-key-provider" data-voice-provider="" aria-label={t("Provider")} value={voiceFish ? "fish" : "openai"} onChange={(event) => setVoiceFish(event.target.value === "fish")}>
                        <option value="openai">OpenAI</option>
                        <option value="fish">Fish Audio</option>
                      </select>
                      <input
                        className="input voice-key-input"
                        type="password"
                        value={voiceKey}
                        placeholder={voiceFish ? "Fish Audio API key" : "sk-..."}
                        aria-label={t("OpenAI API key")}
                        autoComplete="off"
                        spellCheck={false}
                        autoCapitalize="off"
                        autoCorrect="off"
                        onChange={(event) => setVoiceKey(event.target.value)}
                      />
                      <button type="submit" className="btn voice-key-save" disabled={voiceBusy || !voiceKey.trim()}>{t("Save key")}</button>
                      <button type="button" className="btn btn-ghost voice-key-remove" disabled={voiceBusy || !voice.configured} onClick={() => void changeVoiceKey(null)}>{t("Remove key")}</button>
                    </form>
                  )}
                  {voiceError && <p className="settings-hint voice-error" role="alert">{voiceError}</p>}
                  <p className="settings-hint voice-privacy">
                    {voice && !voice.configured
                      ? t("Without a key the browser recognizes the speech: Chrome and Edge send the audio to Google or Microsoft. Nothing is recorded until you press the mic.")
                      : t("Audio is sent to OpenAI with your key. Nothing is recorded until you press the mic.")}
                  </p>
                </div>
              </div>

              <div className="voice-group">
                <h4 className="voice-group-title">{t("Gemini API key (live conversation)")}</h4>
                <div className="voice-group-body">
                  {voice && <p className="settings-hint voice-status">{voice.live ? t("Gemini key saved on this PC") : t("No Gemini key: the companion answers after each question, not live")}</p>}
                  {voice && (
                    <form className="voice-key" onSubmit={(event) => { event.preventDefault(); if (geminiKey.trim()) void changeVoiceKey(geminiKey.trim(), true); }}>
                      <input className="input voice-key-input" type="password" data-voice-gemini-key="" value={geminiKey} placeholder={t("Gemini API key (live conversation)")} aria-label={t("Gemini API key (live conversation)")}
                        autoComplete="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" onChange={(event) => setGeminiKey(event.target.value)} />
                      <button type="submit" className="btn voice-key-save" disabled={voiceBusy || !geminiKey.trim()}>{t("Save key")}</button>
                      <button type="button" className="btn btn-ghost voice-key-remove" disabled={voiceBusy || !voice.live} onClick={() => void changeVoiceKey(null, true)}>{t("Remove key")}</button>
                    </form>
                  )}
                  <p className="settings-hint voice-privacy">{t("With a Gemini key the companion's Talk button holds a live spoken conversation. Your voice and the text of your terminals go to Google, and Google bills your key. Nothing is sent until you press Talk.")}</p>
                </div>
              </div>

              {settings.voiceInput && (
                <div className="voice-group">
                  <h4 className="voice-group-title">{t("Tidy dictated text")}</h4>
                  <div className="voice-group-body">
                    <div className="settings-row">
                      <div><span className="settings-label">{t("In chat")}</span><span className="settings-description">{t("Drops fillers and fixes spacing; code and paths stay as spoken")}</span></div>
                      <Toggle label={t("Tidy dictated text in chat")} checked={settings.voicePolishChat} onChange={(voicePolishChat) => update({ voicePolishChat })} />
                    </div>
                    <div className="settings-row">
                      <div><span className="settings-label">{t("In the terminal")}</span><span className="settings-description">{t("Off keeps a command exactly as transcribed")}</span></div>
                      <Toggle label={t("Tidy dictated text in the terminal")} checked={settings.voicePolishTerminal} onChange={(voicePolishTerminal) => update({ voicePolishTerminal })} />
                    </div>
                  </div>
                </div>
              )}
            </section>

            <section className="settings-section" data-keywords={t("remote PC SSH add bridge")} data-nav="remote">
              <h3>{t("Remote PCs")}</h3>
              <div className="settings-card">
                <div className="settings-row">
                  <div><span className="settings-label">{t("Add PC")}</span><span className="settings-description">{t("Connect another PC over an SSH alias or user@host. Its workspaces join the sidebar.")}</span></div>
                  <button type="button" className="btn" onClick={actions.openAddPc}><Monitor aria-hidden="true" />{t("Add PC")}</button>
                </div>
                {/* the switch is the server's and waits for its answer; Add PC never does */}
                {pcSettings && <div className="settings-row">
                  <div><span className="settings-label">{t("Update PC bridges automatically")}</span><span className="settings-description">{t("When an app update needs a newer bridge, PCs that connect with their saved key are updated in the background. PCs that need a password ask first.")}</span></div>
                  <Toggle label={t("Update PC bridges automatically")} checked={pcSettings.auto_update_bridges} onChange={(auto_update_bridges) => void updatePcSettings({ auto_update_bridges })} />
                </div>}
              </div>
              {pcSettingsError && <p className="settings-hint" role="alert">{pcSettingsError}</p>}
            </section>

            <section className="settings-section" data-keywords={t("Android mirror mirroring ADB scrcpy USB Wi-Fi LTE relay")} data-nav="android">
              <h3>{t("Android screen mirroring")}</h3>
              <div className="settings-card settings-card-block">
                {androidSeen ? <AndroidPanel readOnly={auth?.role === "watch"} /> : <p className="settings-hint">{t("Loading…")}</p>}
              </div>
            </section>

            <section className="settings-section" data-keywords={t("usage plan limits subscription meters")} data-nav="usage">
              <h3>{t("Subscription usage")}</h3>
              <div className="settings-card">
                <div className="settings-row">
                  <div><span className="settings-label">{t("Show plan limits")}</span><span className="settings-description">{t("Shows how much of each AI plan the tools on the server's PC have used. Turning this on sends those tools' sign-ins to each provider to ask for the usage; they are never refreshed here.")}</span></div>
                  <Toggle label={t("Show plan limits")} checked={settings.showUsage} onChange={(showUsage) => update({ showUsage })} />
                </div>
                {settings.showUsage && (
                  <div className="settings-row">
                    <span className="settings-label">{t("Meters show")}</span>
                    <div className="segmented" aria-label={t("Meters show")}>
                      {(["used", "left"] as const).map((usageCount) => (
                        <button key={usageCount} type="button" aria-pressed={settings.usageCount === usageCount} onClick={() => update({ usageCount })}>
                          {t(usageCount === "used" ? "Used" : "Remaining")}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {settings.showUsage && (
                  <div className="settings-row">
                    <span className="settings-label">{t("Meter position")}</span>
                    <div className="segmented" aria-label={t("Meter position")}>
                      {(["footer", "top"] as const).map((usagePlacement) => (
                        <button key={usagePlacement} type="button" aria-pressed={settings.usagePlacement === usagePlacement} onClick={() => update({ usagePlacement })}>
                          {t(usagePlacement === "top" ? "Top of the list" : "Beside Settings")}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              {settings.showUsage && usage.report && usage.report.providers.length > 0 && <UsageAccounts providers={usage.report.providers} />}
            </section>

            <section className="settings-section" data-keywords={t("keyboard shortcuts keys")} data-nav="shortcuts">
              <h3>{t("Shortcuts")}</h3>
              <p className="settings-description">{t("Some keys are reserved by the browser. Changes apply to this device.")}</p>
              <div className="settings-section-actions">
                <button className="btn" onClick={() => update({ shortcutOverrides: {} })}>{t("Reset shortcuts")}</button>
              </div>
              <div className="settings-card">
                <table className="settings-shortcuts">
                  <tbody>{SHORTCUTS.map((shortcut) => (
                    <tr key={shortcut.id}><th scope="row">{t(shortcut.label)}</th><td>{shortcut.id === "voice" ? formatKeys(shortcut.keys).map((key) => <kbd className="kbd" key={key}>{key}</kbd>) : <select className="input" aria-label={t(shortcut.label)} value={Object.hasOwn(settings.shortcutOverrides, shortcut.id) ? settings.shortcutOverrides[shortcut.id] ?? "off" : "default"} onChange={(event) => {
                      const next = { ...settings.shortcutOverrides };
                      if (event.target.value === "default") delete next[shortcut.id];
                      else next[shortcut.id] = event.target.value === "off" ? null : event.target.value;
                      update({ shortcutOverrides: next });
                    }}>
                      <option value="default" title={t("Default")} disabled={shortcutConflict(shortcut.id, shortcutKeys(shortcut.id, {}), settings.shortcutOverrides)}>{compactKeys(shortcut.keys)}</option>
                      <option value="off" title={t("Send keys to terminal")}>{t("Off")}</option>
                      {[..."abcdefghijklmnopqrstuvwxyz0123456789,", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].map((key) => {
                        const conflict = shortcutConflict(shortcut.id, [key], settings.shortcutOverrides);
                        return <option key={key} value={key} disabled={conflict}>{compactKeys(["Mod", "Shift", key])}{conflict ? " — " + t("Already assigned") : ""}</option>;
                      })}
                    </select>}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </section>

            <section className="settings-section" data-keywords={t("install app home screen PWA")} data-nav="install">
              <h3>{t("Install")}</h3>
              <div className="settings-card settings-card-block">
                {installPrompt.installed ? <p className="settings-hint">{t("Installed")}</p> : installPrompt.canInstall ? (
                  <button type="button" className="btn btn-primary" onClick={() => void installPrompt.install()}>{t("Install app")}</button>
                ) : <p className="settings-hint">{installPrompt.help}</p>}
              </div>
            </section>

            <div className="settings-updates-group" data-keywords={t("update version release restart")} data-nav="updates">
              <UpdateControls updates={updates} bridgesFollow={pcSettings?.auto_update_bridges === true} />
              <HerdrUpdateControls enabled={open} />
            </div>
            <section className="settings-section settings-about" data-keywords={t("about version GitHub")} data-nav="about">
              <h3>{t("About")}</h3>
              <div className="settings-card settings-card-block">
                <p><strong>{PRODUCT_LABEL}</strong></p>
                <a className="btn" href="https://github.com/grow1023/termweave" target="_blank" rel="noreferrer"><Star aria-hidden="true" />{t("Star on GitHub")}</a>
                <a href="https://github.com/grow1023/termweave" target="_blank" rel="noreferrer">TermWeave</a>
              </div>
            </section>
            {searching && matchCount === 0 && <p className="settings-empty" role="status">{t("No matching settings")}</p>}
          </div>
        </div>
      </section>
    </div>
  );
}
