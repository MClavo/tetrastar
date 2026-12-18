import { parseTemplate, resolveTemplate } from "@tetrastar/blueprints";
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

function render(
  template: string,
  context: ExecutionContext,
): string | undefined {
  const values = new Map<string, string>();
  for (const part of parseTemplate(template)) {
    if (part.kind === "malformed") return undefined;
    if (part.kind !== "reference") continue;
    const value = context.inputs[part.key] ?? context.outputs[part.key];
    if (typeof value !== "string") return undefined;
    values.set(part.key, value);
  }
  return resolveTemplate(template, values);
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

function codexExecutor(open: OpenCodex): NodeExecutor<CodexNode> {
  return async (node, context, signal) => {
    if (signal.aborted) return { status: "cancelled" };
    const prompt = render(node.prompt, context);
    if (prompt === undefined) return failed(node.id, "unresolved_reference");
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
      outcome = await runSession(session, node, prompt, workspace, signal);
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

export function nodeExecutors(open: OpenCodex): NodeExecutors {
  return {
    Input: () => Promise.resolve({ status: "completed" }),
    Codex: codexExecutor(open),
    Output: (node, context) => {
      const output = render(node.template, context);
      return Promise.resolve(
        output === undefined
          ? failed(node.id, "unresolved_reference")
          : { status: "completed", output },
      );
    },
  };
}
