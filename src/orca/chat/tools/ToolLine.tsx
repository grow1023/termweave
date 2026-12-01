// From stablyai/orca (MIT, Copyright (c) 2026 Lovecast Inc.), src/renderer/src/components/native-chat/tools/lines/NativeChatToolLine.tsx; adapted for TermWeave.
// Changes: no syntax colours for the command (plain <pre>), no web search result links, and the
// tool's images go through the Images slot. `running` comes from the run (TermWeave has no call state).
// TermWeave: a session bot's Task/Agent call carries its sub-agent (shared/types.ts `subagent`): the row
// says the sub-agent's state and opens to the sub-agent's own calls, on the run's neutral hairline rail.
import { ChevronRight } from "lucide-react";
import { useMemo } from "react";

import { useT } from "../../../lib/i18n.ts";
import { cn } from "../../cn.ts";
import { LoadingSpinner } from "../../ui/LoadingSpinner.tsx";
import {
  Expandable,
  isToolCallBlock,
  isToolResultBlock,
  useChatSlots,
  useDisclosure,
  type NativeChatBlock,
  type NativeChatSubagentState,
  type NativeChatToolCallBlock,
  type NativeChatToolResultBlock,
} from "../shared/index.ts";
import { DiffView } from "./DiffView.tsx";
import { diffFromText, diffFromToolCall } from "./lib/diff.ts";
import { nativeChatToolLineView } from "./lib/tool-line-view.ts";
import { CommandMetadata, ToolName } from "./ToolAnnotations.tsx";
import { ToolFileTarget } from "./ToolFileTarget.tsx";
import { ToolIcon } from "./ToolIcon.tsx";
import { ToolOutput } from "./ToolOutput.tsx";
import { ToolRunMembers } from "./ToolRunMembers.tsx";
import { toolRowVerb } from "./words.ts";

const TARGET_CLASS = "min-w-0 truncate text-chat-foreground transition-colors group-hover/tool-line:text-chat-foreground-strong";

type ToolBlock = NativeChatToolCallBlock | NativeChatToolResultBlock;

type Subagent = NonNullable<NativeChatToolCallBlock["subagent"]>;

/** The sub-agent's call still waiting for its answer, while the sub-agent runs. */
function openCall(subagent: Subagent): NativeChatToolCallBlock | null {
  if (subagent.state !== "running") return null;
  const answered = new Set(subagent.calls.filter(isToolResultBlock).map((block) => block.callId));
  return [...subagent.calls].reverse().find((block): block is NativeChatToolCallBlock => isToolCallBlock(block) && !answered.has(block.callId)) ?? null;
}

/** The sub-agent's state as a word beside the row's chevron; failed in the error colour. */
function SubagentState({ state }: { state: NativeChatSubagentState }) {
  const t = useT();
  const word = state === "running" ? t("Running") : state === "completed" ? t("Done") : state === "failed" ? t("Failed") : t("Stopped");
  return (
    <span data-subagent-state={state} className={cn("flex items-center gap-1 text-xs", state === "failed" ? "text-destructive" : "text-chat-foreground-faint")}>
      {state === "running" ? <LoadingSpinner className="size-3" /> : null}
      {word}
    </span>
  );
}

/** Mounted only while open, so collapsed rows do no diff work. */
function ToolLineDetail({ block, body, fullCommand, subagentCalls }: {
  block: ToolBlock; body: NativeChatToolResultBlock | undefined; fullCommand: string | null;
  subagentCalls: { blocks: NativeChatBlock[]; disclosureId: string; running: NativeChatToolCallBlock | null } | null;
}) {
  const { Images } = useChatSlots();
  const diff = isToolCallBlock(block) ? diffFromToolCall(block.name, block.input) : isToolResultBlock(block) ? diffFromText(block.output) : null;
  return (
    <div className="ml-6 space-y-1.5 py-1">
      {subagentCalls ? <ToolRunMembers blocks={subagentCalls.blocks} disclosureId={subagentCalls.disclosureId} runningCall={subagentCalls.running} /> : null}
      {diff ? <DiffView lines={diff} /> : null}
      {!diff && fullCommand ? (
        <pre
          data-native-chat-code-content
          className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-chat-code-border bg-chat-code-surface p-2 font-mono text-chat-code text-chat-foreground scrollbar-sleek"
        >
          {fullCommand}
        </pre>
      ) : null}
      {body ? <ToolOutput body={body} /> : null}
      {body?.images && body.images.length > 0 ? <Images images={body.images} /> : null}
    </div>
  );
}

/** A tool sentence with its output behind its own remembered disclosure. */
export function ToolLine({ block, result, running = false, disclosureKey }: {
  block: ToolBlock;
  /** Pair output with its call instead of adding a separate Result row. */
  result?: NativeChatToolResultBlock;
  /** The run is live and this is its call without a result. */
  running?: boolean;
  /** Identity this line's open state is remembered under while it is unmounted. */
  disclosureKey?: string;
}) {
  const t = useT();
  const { open: expanded, setOpen: setExpanded } = useDisclosure(disclosureKey, false);
  const view = useMemo(() => nativeChatToolLineView(block, result, running), [block, result, running]);
  const isCall = isToolCallBlock(block);
  const name = isCall ? block.name : t("Result");
  const { label: sharedLabel, body, resultPreview } = view;
  const subagent = isCall ? block.subagent : undefined;
  const failed = view.failed || subagent?.state === "failed";
  // a running sub-agent has no output yet, but its own calls are worth opening
  const subagentCalls = subagent !== undefined && subagent.calls.length > 0
    ? { blocks: subagent.calls, disclosureId: `${disclosureKey ?? block.callId}:subagent`, running: openCall(subagent) }
    : null;
  const hasDetail = view.hasDetail || subagentCalls !== null;
  const label = sharedLabel && { ...sharedLabel, verb: sharedLabel.verb === null ? null : toolRowVerb(sharedLabel.verb, t) };
  // A call opens to its output; its arguments are the row's own words, bar a shortened command.
  const fullCommand = label?.commandDetail ?? null;
  const commandAlone = label?.command === true && label.verb !== null && label.target.length > 0;

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => hasDetail && setExpanded(!expanded)}
        className={cn(
          "group/tool-line flex min-h-6.5 w-full min-w-0 items-center gap-2 rounded-md text-left font-sans text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:min-h-11",
          hasDetail ? "cursor-pointer" : "cursor-default",
        )}
        aria-expanded={hasDetail ? expanded : undefined}
      >
        {isCall ? (
          <ToolIcon mcpIdentity={block.mcpIdentity} rowWord={name} className={failed ? "text-destructive/70" : "text-chat-foreground-faint"} />
        ) : (
          /* Result labels identify no tool category; reserve an empty slot for alignment. */
          <span aria-hidden className="size-4 shrink-0" />
        )}
        {label?.verb && label.verb !== name ? <span className="sr-only">{name} </span> : null}
        {commandAlone ? (
          // The run's header already says these ran; the row is the command itself.
          <span className="sr-only">{label?.verb} </span>
        ) : (
          <span className={cn("text-chat-foreground-faint transition-colors group-hover/tool-line:text-chat-foreground", label?.verb ? "shrink-0" : "min-w-0 truncate")}>
            {label?.verb ?? (isCall ? <ToolName name={name} mcpIdentity={block.mcpIdentity} /> : name)}
          </span>
        )}
        {label?.filePath ? (
          <ToolFileTarget path={label.filePath} label={label.target} className={TARGET_CLASS} />
        ) : (label?.target ?? resultPreview) ? (
          <span className={TARGET_CLASS} title={label?.title ?? resultPreview}>{label?.target ?? resultPreview}</span>
        ) : null}
        <span className="ml-auto flex shrink-0 items-center gap-1.5 pl-2">
          {isCall ? <CommandMetadata block={block} /> : null}
          {subagent ? <SubagentState state={subagent.state} /> : null}
          {hasDetail ? (
            <ChevronRight className={cn("size-3.5 shrink-0 text-chat-foreground-faint transition-transform motion-reduce:transition-none", expanded && "rotate-90")} />
          ) : null}
        </span>
      </button>
      {hasDetail ? (
        <Expandable open={expanded}>
          <ToolLineDetail block={block} body={body} fullCommand={fullCommand} subagentCalls={subagentCalls} />
        </Expandable>
      ) : null}
    </div>
  );
}
