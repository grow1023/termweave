// The companion's voice (SPEC F5): hold Talk (or tap to start and stop) and what was said goes as a
// question; the first two sentences of the answer are read aloud. A spoken "approve" approves nothing:
// speech only ever becomes a chat message, and an action still needs Allow on its card (F16).
// Without the microphone's permission, a row offers to ask for it and says where the setting is.
// With a Gemini key on the server, Talk holds a live conversation instead (lib/geminiLive.ts): the voice
// answers at once and hands what needs files, terminals or an action to the companion as a spoken question.
import { Mic, Square, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { spokenSentences } from "../lib/companionVoice.ts";
import { useT } from "../lib/i18n.ts";
import { useSettings } from "../lib/settings.ts";
import { fetchVoiceStatus, startVoiceLive } from "../lib/api.ts";
import { startLive } from "../lib/geminiLive.ts";
import { LESSONS_EVENT } from "./CompanionLessons.tsx";
import { speechLang, useVoiceInput, VOICE_CONFIG_EVENT } from "../lib/voice.ts";

const SPEAK_KEY = "termweave:companion-speak";
const ANSWER_WAIT_MS = 180_000;
const MAC_MIC_SETTINGS = "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone";

interface ChatRow { itemId: string; body: { kind: string; role?: string; text?: string; state?: string; resolution?: { state?: string } } }

async function chatRows(id: string): Promise<ChatRow[]> {
  const response = await fetch(`/api/bots/${encodeURIComponent(id)}/chat?direction=tail&limit=60`);
  const body = await response.json().catch(() => null) as { items?: ChatRow[] } | null;
  return response.ok && Array.isArray(body?.items) ? body.items : [];
}
const cardWaits = (rows: readonly ChatRow[]): boolean => rows.some((row) => row.body.kind === "approval" && row.body.resolution?.state === "pending");
/** what the companion wrote after the row `before`, and whether its turn still runs */
function answerSince(rows: readonly ChatRow[], before: string | undefined): { text: string; running: boolean } {
  const from = before === undefined ? -1 : rows.findIndex((row) => row.itemId === before);
  return {
    text: rows.slice(from + 1).filter((row) => row.body.kind === "message" && row.body.role === "assistant").map((row) => row.body.text ?? "").join(" "),
    running: rows.some((row) => row.body.kind === "turn" && row.body.state === "running"),
  };
}
const CARD_WAITS = "An approval card waits on the screen. Tell the owner to press Allow or Deny on it; nothing runs before that.";
const lastAnswer = (rows: readonly ChatRow[]): ChatRow | undefined => [...rows].reverse().find((row) => row.body.kind === "message" && row.body.role === "assistant");

function storedSpeak(): boolean {
  try { return window.localStorage.getItem(SPEAK_KEY) !== "off"; } catch { return true; }
}

type MicHelp = null | "ask" | "blocked" | "allowed";

export function CompanionVoice({ companionId, connected, onAsk, subject = "companion", toggleAsked = false, onToggleDone, remembers = false }: {
  /** the chat the voice talks into: a companion's id, or a session bot's */
  companionId: string | null;
  connected: boolean;
  /** whose chat it is: the labels name it */
  subject?: "companion" | "bot";
  /** the talk shortcut was pressed: the conversation starts or ends once the chat and the voice are ready, then onToggleDone */
  toggleAsked?: boolean;
  onToggleDone?: () => void;
  /** a live conversation that ends is noted as a lesson (the companion's tutor memory) */
  remembers?: boolean;
  /** sends what was said as the owner's spoken message, with what they heard of an answer they cut short; false when it could not be sent */
  onAsk: (text: string, heard: string | null) => Promise<boolean>;
}) {
  const t = useT();
  const { resolvedLanguage } = useSettings();
  const [partial, setPartial] = useState("");
  const [speak, setSpeak] = useState(storedSpeak);
  const [help, setHelp] = useState<MicHelp>(null);
  const [note, setNote] = useState<string | null>(null);
  const run = useRef(0);
  const latest = useRef({ companionId, onAsk, speak, language: resolvedLanguage });
  latest.current = { companionId, onAsk, speak, language: resolvedLanguage };

  /** the sentences of the answer being read: how many were queued, and how many the owner heard to the end */
  const saying = useRef<{ sentences: string[]; heard: number; done: boolean } | null>(null);
  /** what the owner heard of an answer they cut short, for the next spoken message */
  const cutShort = useRef<string | null>(null);
  /** the server's voice (Fish Audio) when it has one: its sentences play one after another through this */
  const player = useRef<HTMLAudioElement | null>(null);
  const serverVoice = useRef(false);
  /** the server holds a Gemini key: Talk starts and ends a live conversation */
  const [liveReady, setLiveReady] = useState(false);
  const [liveOn, setLiveOn] = useState(false);
  const liveStop = useRef<(() => void) | null>(null);
  const liveWho = useRef<"user" | "model" | null>(null);
  /** what was said in the live conversation, for the lesson note written when it ends */
  const liveSaid = useRef<string[]>([]);
  const [statusKnown, setStatusKnown] = useState(false);
  useEffect(() => () => liveStop.current?.(), [companionId]);
  useEffect(() => {
    const load = (): void => { void fetchVoiceStatus().then((status) => { serverVoice.current = status.speech === true; setLiveReady(status.live === true); setStatusKnown(true); }, () => { setStatusKnown(true); serverVoice.current = false; setLiveReady(false); }); };
    load();
    window.addEventListener(VOICE_CONFIG_EVENT, load);
    return () => window.removeEventListener(VOICE_CONFIG_EVENT, load);
  }, []);
  const hush = useCallback((): void => {
    run.current += 1;
    const now = saying.current;
    // cut short while sentences were still to come: the companion is told how far the owner heard
    if (now && (!now.done || now.heard < now.sentences.length)) cutShort.current = now.sentences.slice(0, now.heard).join(" ");
    saying.current = null;
    try { window.speechSynthesis?.cancel(); } catch { /* nothing was speaking */ }
    player.current?.pause();
    player.current = null;
  }, []);
  useEffect(() => hush, [hush]);

  /** Reads the answer to the question just sent, sentence by sentence as it is written, not after it ends. */
  const readAnswer = useCallback(async (id: string, before: string | undefined): Promise<void> => {
    const mine = ++run.current;
    const useServer = serverVoice.current;
    if (!useServer && (typeof SpeechSynthesisUtterance === "undefined" || !window.speechSynthesis)) return;
    const state = { sentences: [] as string[], heard: 0, done: false };
    // the server's voice: each sentence is fetched at once and played after the one before it
    let line: Promise<void> = Promise.resolve();
    const sayWithServer = (sentence: string): void => {
      const clip = fetch("/api/voice/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: sentence }) })
        .then(async (response) => response.ok ? URL.createObjectURL(await response.blob()) : null).catch(() => null);
      line = line.then(async () => {
        const url = await clip;
        if (mine !== run.current) { if (url) URL.revokeObjectURL(url); return; }
        // the provider refused or is unreachable: this sentence is not read, the text is on screen
        if (url === null) return;
        await new Promise<void>((resolve) => {
          const audio = new Audio(url);
          player.current = audio;
          const end = (heard: boolean): void => { URL.revokeObjectURL(url); if (heard && saying.current === state) state.heard += 1; resolve(); };
          audio.onended = () => end(true);
          audio.onerror = () => end(false);
          audio.onpause = () => { if (!audio.ended) end(false); };
          void audio.play().catch(() => end(false));
        });
      });
    };
    saying.current = state;
    const end = Date.now() + ANSWER_WAIT_MS;
    while (Date.now() < end && mine === run.current) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      const rows = await chatRows(id).catch(() => [] as ChatRow[]);
      if (mine !== run.current) return;
      const { text, running } = answerSince(rows, before);
      const sentences = spokenSentences(text, !running);
      for (const sentence of sentences.slice(state.sentences.length)) {
        if (useServer) { sayWithServer(sentence); continue; }
        const utterance = new SpeechSynthesisUtterance(sentence);
        utterance.lang = speechLang(latest.current.language);
        utterance.onend = () => { if (saying.current === state) state.heard += 1; };
        window.speechSynthesis.speak(utterance);
      }
      state.sentences = sentences;
      // the turn is over (a waiting card keeps it running: nothing more is read until the owner answers it)
      if (!running && text !== "") { state.done = true; return; }
    }
  }, []);

  const onText = useCallback((result: { text: string; phase: "raw" | "polished" }): void => {
    const text = result.text.trim();
    const id = latest.current.companionId;
    if (result.phase !== "raw" || text === "" || id === null) return;
    setPartial("");
    void (async () => {
      const rows = await chatRows(id).catch(() => [] as ChatRow[]);
      // a card still waits: this question only queues behind it, and silence would read as a broken companion
      if (cardWaits(rows)) setNote(subject === "bot" ? t("A card above waits for Allow or Deny. The bot answers after that.") : t("A card above waits for Allow or Deny. The companion answers after that."));
      const before = latest.current.speak ? lastAnswer(rows)?.itemId : undefined;
      const heard = cutShort.current;
      cutShort.current = null;
      if (await latest.current.onAsk(text, heard === "" ? null : heard) && latest.current.speak) void readAnswer(id, before);
    })();
  }, [readAnswer, subject, t]);

  /** The live voice hands a question to the companion: it goes as a spoken message, and the answer is the tool's result. */
  const askClaude = useCallback(async (question: string, signal: AbortSignal): Promise<string> => {
    const id = latest.current.companionId;
    if (id === null || question.trim() === "") return "No question was given.";
    const first = await chatRows(id).catch(() => [] as ChatRow[]);
    if (cardWaits(first)) return CARD_WAITS;
    const before = lastAnswer(first)?.itemId;
    if (!await latest.current.onAsk(question.trim(), null)) return "The question could not be sent to Claude.";
    const end = Date.now() + ANSWER_WAIT_MS;
    while (Date.now() < end && !signal.aborted) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      const rows = await chatRows(id).catch(() => [] as ChatRow[]);
      const { text, running } = answerSince(rows, before);
      if (text !== "" && !running) return text;
      // a waiting card keeps the turn running: the voice says so instead of staying silent
      if (cardWaits(rows)) return `${text} ${CARD_WAITS}`.trim();
    }
    return "Claude has not answered yet. Its answer will appear in the chat.";
  }, []);
  const toggleLive = (): void => {
    if (liveStop.current) { liveStop.current(); return; }
    const id = companionId;
    if (id === null) return;
    setNote(null);
    setHelp(null);
    hush();
    setLiveOn(true);
    liveSaid.current = [];
    liveStop.current = startLive(() => startVoiceLive(id), {
      onText: (who, delta) => {
        const said = liveSaid.current;
        if (who === liveWho.current && said.length > 0) said[said.length - 1] += delta; else said.push(`${who === "user" ? "owner" : "tutor"}: ${delta}`);
        const same = who === liveWho.current; liveWho.current = who; setPartial((shown) => (same ? shown + delta : delta).slice(-120)); },
      ask: askClaude,
      onEnd: (error) => {
        liveStop.current = null;
        liveWho.current = null;
        const said = liveSaid.current.join("\n");
        liveSaid.current = [];
        // the server asks the companion's Claude for a note of the lesson and keeps it; a failure there loses only the note
        if (remembers && said.length >= 80) {
          void fetch(`/api/bots/${encodeURIComponent(id)}/lessons`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ transcript: said }) })
            .then(() => window.dispatchEvent(new Event(LESSONS_EVENT)), () => {});
        }
        setLiveOn(false);
        setPartial("");
        if (error === "permission") setHelp("ask"); else if (error !== undefined) setNote(t("The live conversation ended: {why}", { why: error }));
      },
    });
  };

  const voice = useVoiceInput({ mode: "chat", enabled: true, polish: false, onText, onPartial: setPartial });
  const recording = voice.state === "starting" || voice.state === "recording";
  useEffect(() => { if (voice.state === "idle") setPartial(""); }, [voice.state]);
  useEffect(() => {
    if (voice.error === "permission") { setHelp("ask"); setNote(null); }
    else if (voice.error === "no_mic") setNote(t("No microphone found"));
    else if (voice.error === "no_speech") setNote(t("No speech was heard"));
    else if (voice.error !== null) setNote(t("Transcription failed"));
  }, [voice.error, t]);

  const unavailable = voice.unavailableReason === "insecure" ? t("Voice input needs HTTPS")
    : voice.unavailableReason === "not_configured" ? t("Add an OpenAI API key in Settings > Voice input")
      : voice.unavailableReason === "unsupported" ? t("This browser cannot record audio") : null;

  const press = (): void => {
    if (unavailable !== null) { setNote(unavailable); return; }
    setNote(null);
    hush();
    voice.press();
  };
  /** Asks the browser for the microphone; a browser that already refused answers at once, with no window. */
  const allowMic = async (): Promise<void> => {
    if (!navigator.mediaDevices?.getUserMedia) { setNote(t("Voice input needs HTTPS")); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) track.stop();
      setHelp("allowed");
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotFoundError" || name === "OverconstrainedError") { setHelp(null); setNote(t("No microphone found")); } else setHelp("blocked");
    }
  };
  // the talk shortcut: acted on once the chat and the voice status are known (the window may have just opened)
  useEffect(() => {
    if (!toggleAsked || companionId === null || !connected || !statusKnown) return;
    onToggleDone?.();
    if (liveReady || liveStop.current) toggleLive(); else press();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the handlers read the latest state themselves
  }, [toggleAsked, companionId, connected, statusKnown, liveReady]);
  const toggleSpeak = (): void => {
    const next = !speak;
    setSpeak(next);
    if (!next) hush();
    try { window.localStorage.setItem(SPEAK_KEY, next ? "on" : "off"); } catch { /* until a reload */ }
  };
  const onMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform) && navigator.maxTouchPoints === 0;
  const pointerUpAt = useRef(-Infinity);
  const talkLabel = liveOn ? t("End the conversation")
    : liveReady ? (subject === "bot" ? t("Talk with the bot (tap to start, tap to end)") : t("Talk with the companion (tap to start, tap to end)"))
      : recording ? t("Stop and send")
        : subject === "bot" ? t("Talk to the bot (hold, or tap to start and stop)") : t("Talk to the companion (hold, or tap to start and stop)");
  return (
    <div className="companion-voice" data-companion-voice={voice.state} data-voice-subject={subject}>
      <div className="companion-voice-row">
        <button type="button" className="companion-talk" data-companion-talk="" aria-pressed={recording || liveOn} aria-label={talkLabel} title={talkLabel}
          disabled={companionId === null || !connected || voice.state === "transcribing"}
          onPointerDown={(event) => { if (event.button !== 0 || liveReady) return; event.preventDefault(); event.currentTarget.setPointerCapture?.(event.pointerId); press(); }}
          onPointerUp={() => { if (liveReady) return; pointerUpAt.current = performance.now(); if (unavailable === null) voice.release(); }}
          onPointerCancel={() => { if (!liveReady && unavailable === null) voice.release(); }}
          // a pointer already acted on pointerdown; this is the keyboard's press
          onClick={() => { if (liveReady) toggleLive(); else if (performance.now() - pointerUpAt.current > 500) press(); }}>
          {recording || liveOn ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
          <span>{recording || liveOn ? t("Listening…") : voice.state === "transcribing" ? t("Transcribing…") : t("Talk")}</span>
        </button>
        <button type="button" role="switch" aria-checked={speak} className="companion-speak" data-companion-speak="" aria-label={t("Read answers aloud")} title={t("Read answers aloud")} onClick={toggleSpeak}>
          {speak ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
        </button>
        {partial !== "" && <span className="companion-heard" aria-live="polite">{partial}</span>}
      </div>
      {note && <p className="companion-alert" role="alert">{note}</p>}
      {help !== null && (
        <div className="companion-mic-help" role="status" data-companion-mic-help={help}>
          {help === "ask" && <><span>{t("The microphone is not allowed yet.")}</span><button type="button" onClick={() => void allowMic()}>{t("Allow the microphone")}</button></>}
          {help === "allowed" && <span>{t("The microphone is allowed. Press Talk and speak.")}</span>}
          {help === "blocked" && (
            <>
              <span>{t("The browser blocks the microphone for this site. Click the icon at the left of the address bar, set Microphone to Allow, then reload the page.")}</span>
              {/* the browser asks before it opens System Settings; only a Mac has this page */}
              {onMac && <a href={MAC_MIC_SETTINGS} data-companion-mic-settings="">{t("Open macOS microphone settings")}</a>}
              <button type="button" onClick={() => void allowMic()}>{t("Try again")}</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
