// The live conversation's browser side (Google's Live API, raw WebSocket): the microphone goes up as
// 16 kHz 16-bit PCM, the voice comes back as 24 kHz PCM and plays as it arrives. The voice has one
// tool, ask_claude: everything but talking is the companion's (Claude's) and its approval cards'.
import type { VoiceLiveSession } from "../../shared/voice.ts";

export interface LiveHandlers {
  /** what was heard of the owner ("user") and what the voice said ("model"), as it comes */
  onText(who: "user" | "model", delta: string): void;
  /** the companion's answer to a question the voice handed over; the voice says it */
  ask(question: string, signal: AbortSignal): Promise<string>;
  /** the conversation is over; `error` when the owner did not end it ("permission": the microphone was refused) */
  onEnd(error?: string): void;
}

/** The first message of a session. */
export function liveSetup(session: Pick<VoiceLiveSession, "model" | "instruction">): object {
  return {
    setup: {
      model: session.model,
      generationConfig: { responseModalities: ["AUDIO"] },
      systemInstruction: { parts: [{ text: session.instruction }] },
      tools: [{
        functionDeclarations: [{
          name: "ask_claude",
          description: "Hands one question to Claude, the companion that can read the project's files and terminals and can propose actions on an approval card. Returns Claude's short answer.",
          parameters: { type: "OBJECT", properties: { question: { type: "STRING", description: "the complete question, in the owner's language" } }, required: ["question"] },
        }],
      }],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    },
  };
}

export function pcm16Base64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) view.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), true);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function pcm16Floats(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(bytes.length >> 1);
  for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
  return samples;
}

/** 100 ms of microphone per message: the audio thread hands over 1600 samples at a time */
const MIC_WORKLET = `registerProcessor("tw-live-mic", class extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(1600); this.filled = 0; }
  process(inputs) {
    const channel = inputs[0][0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      this.buffer[this.filled++] = channel[i];
      if (this.filled === this.buffer.length) { this.port.postMessage(this.buffer.slice()); this.filled = 0; }
    }
    return true;
  }
});`;

interface ServerMessage {
  setupComplete?: unknown;
  serverContent?: {
    interrupted?: boolean;
    modelTurn?: { parts?: { inlineData?: { data?: string } }[] };
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
  };
  toolCall?: { functionCalls?: { id?: string; name?: string; args?: { question?: unknown } }[] };
  toolCallCancellation?: { ids?: string[] };
}

type ToolMessage = Pick<ServerMessage, "toolCall" | "toolCallCancellation">;

/**
 * The voice's tool calls. An answer goes back as the call's response. A call the voice cancelled takes no
 * response, and its answer still comes (Claude was asked): it goes as a new turn of text that names the
 * question, so the voice says what Claude said. Seen with the real API 2026-12-02: the voice ended the owner's
 * sentence early, called, cancelled 28 ms later, the answer was dropped here, and the voice made one up.
 */
export function liveTools(send: (message: object) => void, ask: LiveHandlers["ask"], signal: AbortSignal): (message: ToolMessage) => void {
  const cancelled = new Set<string>();
  const turn = (text: string): void => send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } });
  return (message) => {
    for (const id of message.toolCallCancellation?.ids ?? []) cancelled.add(id);
    for (const call of message.toolCall?.functionCalls ?? []) {
      const question = typeof call.args?.question === "string" ? call.args.question : "";
      const wasCancelled = (): boolean => call.id !== undefined && cancelled.has(call.id);
      const respond = (result: string): void => send({ toolResponse: { functionResponses: [{ id: call.id, name: call.name, response: { result, scheduling: "WHEN_IDLE" } }] } });
      if (call.name !== "ask_claude") { if (!wasCancelled()) respond("There is no such tool."); continue; }
      void ask(question, signal).then((result) => {
        if (signal.aborted) return;
        if (!wasCancelled()) { respond(result); return; }
        turn(`[TermWeave, not the owner speaking] Claude has now answered the earlier question "${question}". Claude's answer: ${result}\nTell the owner this answer in short spoken sentences. Add no fact that is not in it.`);
      }, () => {
        if (signal.aborted) return;
        if (!wasCancelled()) { respond("Claude could not be asked."); return; }
        turn(`[TermWeave, not the owner speaking] Claude could not be asked the earlier question "${question}". No answer exists. Tell the owner so and do not guess one.`);
      });
    }
  };
}

/**
 * Starts a live conversation; call it from the tap, so the browser lets the audio play. Returns the
 * function that ends it. `open` asks the server for the one-use connection.
 */
export function startLive(open: () => Promise<VoiceLiveSession>, handlers: LiveHandlers): () => void {
  const abort = new AbortController();
  const speaker = new AudioContext();
  // ponytail: a 16 kHz context resamples the microphone in Chrome and WebKit; Firefox refuses a
  // microphone in a context of another rate, and the owner sees the failure. Resample in the worklet if Firefox matters.
  const mic = new AudioContext({ sampleRate: 16000 });
  let stream: MediaStream | null = null;
  let socket: WebSocket | null = null;
  let ended = false;
  let playAt = 0;
  const playing = new Set<AudioBufferSourceNode>();

  const end = (error?: string): void => {
    if (ended) return;
    ended = true;
    abort.abort();
    for (const track of stream?.getTracks() ?? []) track.stop();
    void speaker.close().catch(() => {});
    void mic.close().catch(() => {});
    socket?.close();
    handlers.onEnd(error);
  };
  const send = (message: object): void => { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); };
  const hush = (): void => {
    for (const source of playing) { try { source.stop(); } catch { /* it had ended */ } }
    playing.clear();
    playAt = 0;
  };
  const play = (base64: string): void => {
    const samples = pcm16Floats(base64);
    if (samples.length === 0) return;
    const buffer = speaker.createBuffer(1, samples.length, 24000);
    buffer.copyToChannel(samples, 0);
    const source = speaker.createBufferSource();
    source.buffer = buffer;
    source.connect(speaker.destination);
    playAt = Math.max(speaker.currentTime, playAt);
    source.start(playAt);
    playAt += buffer.duration;
    playing.add(source);
    source.onended = () => playing.delete(source);
  };
  const listen = async (): Promise<void> => {
    if (stream === null) return;
    const url = URL.createObjectURL(new Blob([MIC_WORKLET], { type: "text/javascript" }));
    try { await mic.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    const node = new AudioWorkletNode(mic, "tw-live-mic");
    node.port.onmessage = (event: MessageEvent<Float32Array>) => send({ realtimeInput: { audio: { data: pcm16Base64(event.data), mimeType: "audio/pcm;rate=16000" } } });
    mic.createMediaStreamSource(stream).connect(node);
  };
  const tools = liveTools(send, handlers.ask, abort.signal);
  const handle = async (message: ServerMessage): Promise<void> => {
    if (message.setupComplete !== undefined) await listen();
    const content = message.serverContent;
    if (content?.interrupted) hush();
    for (const part of content?.modelTurn?.parts ?? []) if (part.inlineData?.data) play(part.inlineData.data);
    if (content?.inputTranscription?.text) handlers.onText("user", content.inputTranscription.text);
    if (content?.outputTranscription?.text) handlers.onText("model", content.outputTranscription.text);
    tools(message);
  };

  void (async () => {
    try {
      void speaker.resume().catch(() => {});
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("no microphone API", "NotAllowedError");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (ended) { for (const track of stream.getTracks()) track.stop(); return; }
      const session = await open();
      if (ended) return;
      socket = new WebSocket(session.url);
      socket.onopen = () => send(liveSetup(session));
      // messages are handled in the order they came: audio must not overtake itself
      let line: Promise<void> = Promise.resolve();
      socket.onmessage = (event: MessageEvent<string | Blob>) => {
        line = line.then(async () => handle(JSON.parse(typeof event.data === "string" ? event.data : await event.data.text()) as ServerMessage)).catch(() => {});
      };
      socket.onclose = (event) => end(event.reason ? event.reason.slice(0, 200) : `the connection closed (${event.code})`);
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      end(name === "NotAllowedError" || name === "SecurityError" ? "permission" : error instanceof Error ? error.message.slice(0, 200) : "it could not start");
    }
  })();
  return () => end();
}
