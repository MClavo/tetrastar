import { z } from "zod";
import {
  CodexError,
  type ExecutionEvent,
  type ExecutionResult,
  type Outcome,
  type SessionReference,
} from "../application/contracts.ts";

const identifier = z.string().min(1);
const itemHeader = z.object({ type: identifier, id: identifier });
const assistant = z.object({ text: z.string(), phase: z.string().nullish() });
const activity = z.object({ status: identifier });
const terminal = z.object({
  turn: z.object({
    id: identifier,
    status: z.enum(["completed", "interrupted", "failed"]),
    items: z.array(z.unknown()),
    error: z.object({ codexErrorInfo: z.unknown() }).nullish(),
  }),
});
const count = z.int().nonnegative();
const usage = z.object({
  tokenUsage: z.object({
    last: z.object({
      inputTokens: count,
      outputTokens: count,
      totalTokens: count,
    }),
  }),
});
const delta = z.object({ itemId: identifier, delta: z.string() });
const scope = z.object({ threadId: identifier, turnId: identifier });
const itemEvent = z.object({ item: z.unknown() });

export function collectTurn(
  reference: SessionReference,
  turnId: string,
  observe: (event: ExecutionEvent) => void,
) {
  const { threadId, workspace } = reference;
  const identity = { threadId, turnId };
  const result = Promise.withResolvers<ExecutionResult>();
  const completed = new Set<string>();
  const started = new Set<string>();
  const fragments = new Map<string, string>();
  let legacyAnswer: string | undefined;
  let finalAnswer: string | undefined;
  let done = false;
  function emit(event: ExecutionEvent) {
    try {
      observe(event);
    } catch {
      if (!done) throw new CodexError("observer");
    }
  }
  function finish(outcome: Outcome) {
    if (done) return;
    done = true;
    const output =
      finalAnswer ??
      legacyAnswer ??
      (outcome.status === "completed"
        ? ""
        : (Array.from(fragments.values()).at(-1) ?? ""));
    result.resolve({ ...identity, workspace, output, ...outcome });
    emit({ ...identity, type: "finished", ...outcome });
  }
  function item(raw: unknown, stage: "started" | "completed") {
    const { id: itemId, type } = itemHeader.parse(raw);
    if (completed.has(itemId) || (stage === "started" && started.has(itemId)))
      return;
    (stage === "completed" ? completed : started).add(itemId);
    const base = { ...identity, itemId, stage };
    switch (type) {
      case "agentMessage": {
        if (stage === "started") return;
        const { text, phase } = assistant.parse(raw);
        fragments.delete(itemId);
        if (phase == null) legacyAnswer = text;
        if (phase === "final_answer") finalAnswer = text;
        emit({ ...identity, type: "message", itemId, text });
        break;
      }
      case "commandExecution": {
        const { status, exitCode } = activity
          .extend({ exitCode: z.int().nullable() })
          .parse(raw);
        emit({ ...base, type: "command", status, exitCode });
        break;
      }
      case "fileChange": {
        const { status, changes } = activity
          .extend({ changes: z.array(z.object({ path: z.string() })) })
          .parse(raw);
        emit({
          ...base,
          type: "files",
          status,
          paths: changes.map((change) => change.path),
        });
        break;
      }
      case "collabAgentToolCall":
      case "dynamicToolCall":
      case "mcpToolCall": {
        const { status, tool } = activity
          .extend({ tool: identifier })
          .parse(raw);
        emit({ ...base, type: "tool", status, name: tool });
        break;
      }
    }
  }
  function receive(method: string, params: unknown) {
    if (done) return;
    if (method === "turn/completed") {
      const { turn } = terminal.parse(params);
      if (turn.id !== turnId) return;
      for (const entry of turn.items) item(entry, "completed");
      if (turn.status === "failed") {
        finish({
          status: "failed",
          error: new CodexError(
            turn.error?.codexErrorInfo === "unauthorized"
              ? "authentication"
              : "execution",
          ),
        });
      } else finish({ status: turn.status });
      return;
    }
    if (scope.parse(params).turnId !== turnId) return;
    switch (method) {
      case "item/agentMessage/delta": {
        const update = delta.parse(params);
        if (completed.has(update.itemId)) return;
        fragments.set(
          update.itemId,
          (fragments.get(update.itemId) ?? "") + update.delta,
        );
        emit({ ...identity, type: "text", ...update });
        break;
      }
      case "item/started":
      case "item/completed":
        item(
          itemEvent.parse(params).item,
          method === "item/started" ? "started" : "completed",
        );
        break;
      case "thread/tokenUsage/updated":
        emit({
          ...identity,
          type: "usage",
          ...usage.parse(params).tokenUsage.last,
        });
        break;
    }
  }
  return {
    turnId,
    get done() {
      return done;
    },
    start() {
      emit({ ...identity, type: "started" });
    },
    receive,
    result: result.promise,
    fail(error: CodexError) {
      finish({ status: "failed", error });
    },
  };
}

const methods = new Set([
  "turn/completed",
  "item/started",
  "item/completed",
  "item/agentMessage/delta",
  "thread/tokenUsage/updated",
]);
const thread = z.object({ threadId: identifier });
export function relevant(method: string, params: unknown, threadId: string) {
  return methods.has(method) && thread.parse(params).threadId === threadId;
}
