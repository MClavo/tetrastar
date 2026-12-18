import { parseTemplate } from "@tetrastar/blueprints";
import { CodexError, type CodexSession } from "../../codex/index.ts";
import type { PlannedNode } from "../domain/plan.ts";
import {
  nodeFailure,
  type ExecutionContext,
  type ExecutionWorkspace,
  type NodeExecutionFailure,
  type NodeExecutionResult,
  type NodeExecutor,
} from "../domain/runtime.ts";
import { sameWorkspace } from "./workspace.ts";

export type NodeExecutors = {
  readonly [Kind in PlannedNode["type"]]: NodeExecutor<
    Extract<PlannedNode, { type: Kind }>
  >;
};

type OpenCodex = (
  workspaceId: string,
  options: { expectedWorkspace: ExecutionWorkspace },
) => Promise<CodexSession>;
type CodexNode = Extract<PlannedNode, { type: "Codex" }>;

// Measure JSON string content in UTF-16 code units. Counting each surrogate as
// an escape also covers lone surrogates and bounds pairs split across parts.
function escapedLength(value: string) {
  let length = value.length;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (
      code === 0x22 ||
      code === 0x5c ||
      (code >= 8 && code <= 13 && code !== 11)
    )
      length++;
    else if (code < 32 || (code >= 0xd800 && code <= 0xdfff)) length += 5;
  }
  return length;
}

type RenderResult =
  | { ok: true; text: string }
  | { ok: false; reason: "unresolved_reference" | "template_too_large" };

function render(
  template: string,
  context: ExecutionContext,
  budget: number,
): RenderResult {
  const chunks: string[] = [];
  const referenceLengths = new Map<string, number>();
  let remaining = budget;
  for (const part of parseTemplate(template)) {
    if (part.kind === "malformed")
      return { ok: false, reason: "unresolved_reference" };
    const value =
      part.kind === "reference"
        ? (context.inputs[part.key] ?? context.outputs[part.key])
        : part.text;
    if (typeof value !== "string")
      return { ok: false, reason: "unresolved_reference" };
    if (value.length > remaining)
      return { ok: false, reason: "template_too_large" };
    let length: number;
    if (part.kind === "reference") {
      length = referenceLengths.get(part.key) ?? escapedLength(value);
      referenceLengths.set(part.key, length);
    } else {
      length = escapedLength(value);
    }
    remaining -= length;
    if (remaining < 0) return { ok: false, reason: "template_too_large" };
    chunks.push(value);
  }
  return { ok: true, text: chunks.join("") };
}

function failed(nodeId: string, reason: NodeExecutionFailure["reason"]) {
  return { status: "failed", failure: nodeFailure(nodeId, reason) } as const;
}

async function runSession(
  session: CodexSession,
  node: CodexNode,
  prompt: string,
  workspace: ExecutionWorkspace,
  signal: AbortSignal,
): Promise<NodeExecutionResult<CodexNode>> {
  if (signal.aborted) return { status: "cancelled" };
  if (!sameWorkspace(session.reference.workspace, workspace))
    return failed(node.id, "workspace");

  const result = await session.run(prompt);
  if (signal.aborted) return { status: "cancelled" };
  if (!sameWorkspace(result.workspace, workspace))
    return failed(node.id, "workspace");
  switch (result.status) {
    case "interrupted":
      return { status: "cancelled" };
    case "failed":
      return failed(
        node.id,
        result.error.code === "workspace" ? "workspace" : "codex",
      );
    case "completed":
      return { status: "completed", output: result.output };
  }
}

function codexExecutor(
  open: OpenCodex,
  budget: number,
): NodeExecutor<CodexNode> {
  return async (node, context, signal) => {
    if (signal.aborted) return { status: "cancelled" };
    const prompt = render(node.prompt, context, budget);
    if (!prompt.ok) return failed(node.id, prompt.reason);
    const { workspace } = context;
    let outcome: NodeExecutionResult<CodexNode> = failed(node.id, "codex");
    let session: CodexSession | undefined;
    let closing: Promise<void> | undefined;
    function closeSession() {
      return (closing ??= Promise.resolve().then(() => session?.close()));
    }
    function onAbort() {
      // The finally block awaits the same promise and handles any failure.
      void closeSession().catch(() => {});
    }

    try {
      session = await open(workspace.workspaceId, {
        expectedWorkspace: workspace,
      });
      signal.addEventListener("abort", onAbort, { once: true });
      outcome = await runSession(session, node, prompt.text, workspace, signal);
    } catch (error) {
      outcome = signal.aborted
        ? { status: "cancelled" }
        : failed(
            node.id,
            error instanceof CodexError && error.code === "workspace"
              ? "workspace"
              : "codex",
          );
    } finally {
      signal.removeEventListener("abort", onAbort);
      if (session) {
        try {
          await closeSession();
        } catch {
          if (outcome.status !== "failed") outcome = failed(node.id, "cleanup");
        }
      }
    }
    return outcome;
  };
}

export function nodeExecutors(
  open: OpenCodex,
  // Both limits count JSON string content without its surrounding quotes.
  limits: Readonly<{ prompt: number; output: number }> = {
    prompt: 1024 * 1024,
    output: 1024 * 1024,
  },
): NodeExecutors {
  return {
    Input: () => Promise.resolve({ status: "completed" }),
    Codex: codexExecutor(open, limits.prompt),
    Output: (node, context) => {
      const output = render(node.template, context, limits.output);
      return Promise.resolve(
        output.ok
          ? { status: "completed", output: output.text }
          : failed(node.id, output.reason),
      );
    },
  };
}
