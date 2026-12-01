/**
 * The swarm engine process (docs/swarm/CONTRACT.md, "Engine process"): `tw-swarm serve --dir <dir>`,
 * one JSON object per line on stdin and stdout. Started on the first call, answers matched by id,
 * started again once after a crash, ended when the server stops. Without the binary every call fails
 * with `engine_missing`. The engine is the only writer of swarm state: this file holds no swarm rule.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

export class SwarmError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}

/** A line without `id`: a post, a roster or state change, or a stall the engine found. */
export type EngineEvent = Record<string, unknown> & { event: string };

export interface SwarmEngineOptions {
  /** the folder the engine keeps its swarms in: `<state>/swarms` */
  dir: string;
  /** the full command before `serve --dir <dir>`; tests give `[process.execPath, <fake script>]` */
  command?: readonly string[];
  /** where TERMWEAVE_SWARM_ENGINE is read; the server's process.env */
  env?: Readonly<Record<string, string | undefined>>;
  /** the server's folder: the default binary is ../swarm-engine/target/release/tw-swarm from it */
  serverDir?: string;
  onEvent?(event: EngineEvent): void;
  /** a new process answers: the caller reads the swarms again (after a start or a restart) */
  onStart?(): void;
  /** a restarted engine that stayed up this long may be restarted once more */
  restartRefillMs?: number;
  /** how long a request other than `wait` may take before it fails with `engine_timeout` */
  callTimeoutMs?: number;
}

interface Pending { resolve(value: Record<string, unknown>): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }
type Child = ReturnType<typeof Bun.spawn<"pipe", "pipe", "pipe">>;

const MISSING = "the swarm engine is not installed: build swarm-engine (cargo build --release) or set TERMWEAVE_SWARM_ENGINE";

export class SwarmEngine {
  private child: Child | null = null;
  private pending: ReadonlyMap<number, Pending> = new Map();
  private nextId = 1;
  private restarted = false;
  private startedAt = 0;
  private dead = false;
  private stopping = false;
  private exitWatch: Promise<void> | null = null;

  constructor(private readonly options: SwarmEngineOptions) {}

  /** The command that starts the engine, or null when the binary is not there. Checked on every start. */
  command(): string[] | null {
    if (this.options.command) return [...this.options.command, "serve", "--dir", this.options.dir];
    const named = this.options.env?.["TERMWEAVE_SWARM_ENGINE"];
    const binary = named && named !== "" ? named : join(this.options.serverDir ?? join(import.meta.dir, ".."), "..", "swarm-engine", "target", "release", "tw-swarm");
    return existsSync(binary) ? [binary, "serve", "--dir", this.options.dir] : null;
  }

  running(): boolean { return this.child !== null; }

  /** Sends one request and resolves with the engine's answer; a refusal rejects with its code. */
  async call(op: string, fields: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const child = this.ensure();
    const id = this.nextId++;
    const timeoutMs = op === "wait" ? Number(fields["timeout_ms"] ?? 0) + 10_000 : this.options.callTimeoutMs ?? 15_000;
    const answer = new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.settle(id)?.reject(new SwarmError("engine_timeout", `the swarm engine did not answer ${op} in time`));
      }, timeoutMs);
      (timer as { unref?: () => void }).unref?.();
      this.pending = new Map([...this.pending, [id, { resolve, reject, timer }]]);
    });
    try {
      child.stdin.write(`${JSON.stringify({ ...fields, id, op })}\n`);
      child.stdin.flush();
    } catch {
      this.settle(id)?.reject(new SwarmError("engine_crashed", "the swarm engine stopped; try again"));
    }
    const result = await answer;
    if (result["ok"] === true) {
      const { id: _id, ok: _ok, ...rest } = result;
      return rest;
    }
    const code = typeof result["code"] === "string" ? result["code"] : "engine_refused";
    throw new SwarmError(code, typeof result["message"] === "string" ? result["message"] : "the swarm engine refused this");
  }

  /** Ends the process: stdin closes (the engine exits with 0), and a kill follows after a short grace. */
  async stop(graceMs = 2_000): Promise<void> {
    this.stopping = true;
    const child = this.child;
    if (child === null) return;
    try { await child.stdin.end(); } catch { /* already closed */ }
    const exited = await Promise.race([child.exited.then(() => true), Bun.sleep(graceMs).then(() => false)]);
    if (!exited) child.kill("SIGKILL");
    await child.exited.catch(() => {});
    await this.exitWatch;
  }

  // ---- the process ----

  private ensure(): Child {
    if (this.stopping) throw new SwarmError("engine_stopped", "the server is stopping");
    if (this.child !== null) return this.child;
    if (this.dead) throw new SwarmError("engine_failed", "the swarm engine crashed twice; restart TermWeave to try again");
    const command = this.command();
    if (command === null) throw new SwarmError("engine_missing", MISSING);
    let child: Child;
    try {
      child = Bun.spawn(command, { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
    } catch {
      throw new SwarmError("engine_missing", MISSING);
    }
    this.child = child;
    this.startedAt = Date.now();
    void this.readLines(child);
    void this.readStderr(child);
    this.exitWatch = child.exited.then((code) => this.exited(child, code));
    queueMicrotask(() => this.options.onStart?.());
    return child;
  }

  private async readLines(child: Child): Promise<void> {
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      for await (const chunk of chunks(child.stdout)) {
        buffer += decoder.decode(chunk, { stream: true });
        let end = buffer.indexOf("\n");
        while (end >= 0) {
          this.line(buffer.slice(0, end));
          buffer = buffer.slice(end + 1);
          end = buffer.indexOf("\n");
        }
      }
    } catch { /* the process ended; exited() settles what waits */ }
  }

  private async readStderr(child: Child): Promise<void> {
    const decoder = new TextDecoder();
    try {
      for await (const chunk of chunks(child.stderr)) {
        const text = decoder.decode(chunk, { stream: true }).trim();
        if (text !== "") console.error(`swarm engine: ${text}`);
      }
    } catch { /* ended */ }
  }

  private line(raw: string): void {
    if (raw.trim() === "") return;
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { console.error("swarm engine: a line was not JSON"); return; }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return;
    const message = parsed as Record<string, unknown>;
    if (typeof message["id"] === "number") { this.settle(message["id"])?.resolve(message); return; }
    if (typeof message["event"] === "string") {
      try { this.options.onEvent?.(message as EngineEvent); } catch (error) { console.error(`swarm: an event failed: ${error instanceof Error ? error.message : String(error)}`); }
    }
  }

  private settle(id: number): Pending | undefined {
    const entry = this.pending.get(id);
    if (entry === undefined) return undefined;
    clearTimeout(entry.timer);
    this.pending = new Map([...this.pending].filter(([key]) => key !== id));
    return entry;
  }

  /**
   * A crash rejects what waits (a request is never sent twice: post, add and create are not idempotent)
   * and starts the engine again, once. A restarted engine that stayed up for `restartRefillMs` earns one
   * more restart; a second crash before that leaves it stopped until the server starts again.
   */
  private exited(child: Child, code: number | null): void {
    if (this.child !== child) return;
    this.child = null;
    const crashed = !this.stopping;
    for (const id of [...this.pending.keys()]) {
      this.settle(id)?.reject(new SwarmError(crashed ? "engine_crashed" : "engine_stopped", crashed ? "the swarm engine stopped; try again" : "the server is stopping"));
    }
    if (!crashed) return;
    console.error(`swarm engine: exited with code ${String(code)}`);
    if (this.restarted && Date.now() - this.startedAt < (this.options.restartRefillMs ?? 60_000)) {
      this.dead = true;
      return;
    }
    this.restarted = true;
    try { this.ensure(); } catch (error) { console.error(`swarm engine: restart failed: ${error instanceof Error ? error.message : String(error)}`); }
  }
}

/** A process pipe, chunk by chunk (the DOM ReadableStream type has no async iterator). */
async function* chunks(stream: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally { reader.releaseLock(); }
}
