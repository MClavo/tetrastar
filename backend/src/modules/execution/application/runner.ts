import { randomUUID } from "node:crypto";
import type { ReferenceValues } from "../domain/inputs.ts";
import type { ExecutionPlan, PlannedNode } from "../domain/plan.ts";
import {
  canTransitionExecution,
  canTransitionNode,
  isNodeFailureReason,
  nodeFailure,
  type ExecutionContext,
  type ExecutionSnapshot,
  type ExecutionWorkspace,
  type NodeExecutionResult,
  type NodeSnapshot,
} from "../domain/runtime.ts";
import type { NodeExecutors } from "./executors.ts";
import {
  resolveExecutionWorkspace,
  sameWorkspace,
  type ResolveExecutionWorkspace,
} from "./workspace.ts";

function now() {
  return new Date().toISOString();
}

function dispatch(
  executors: NodeExecutors,
  node: PlannedNode,
  context: ExecutionContext,
  signal: AbortSignal,
): Promise<NodeExecutionResult> {
  switch (node.type) {
    case "Input":
      return executors.Input(node, context, signal);
    case "Codex":
      return executors.Codex(node, context, signal);
    case "Output":
      return executors.Output(node, context, signal);
  }
}

function failed(node: PlannedNode, reason: Parameters<typeof nodeFailure>[1]) {
  return { status: "failed", failure: nodeFailure(node.id, reason) } as const;
}

function validateOutcome(
  node: PlannedNode,
  value: unknown,
): NodeExecutionResult {
  if (typeof value !== "object" || value === null || !("status" in value))
    return failed(node, "invalid_executor_result");
  if (value.status === "cancelled") return { status: "cancelled" };
  if (value.status === "completed") {
    if (node.type === "Input" && !("output" in value))
      return { status: "completed" };
    if (
      node.type !== "Input" &&
      "output" in value &&
      typeof value.output === "string"
    )
      return { status: "completed", output: value.output };
  }
  if (value.status === "failed" && "failure" in value) {
    const { failure } = value;
    if (
      typeof failure === "object" &&
      failure !== null &&
      "code" in failure &&
      failure.code === "node_failed" &&
      "nodeId" in failure &&
      failure.nodeId === node.id &&
      "reason" in failure &&
      isNodeFailureReason(failure.reason)
    )
      return failed(node, failure.reason);
  }
  return failed(node, "invalid_executor_result");
}

export function sequentialRun(
  plan: ExecutionPlan,
  inputs: ReferenceValues,
  workspace: ExecutionWorkspace,
  resolve: ResolveExecutionWorkspace,
  executors: NodeExecutors,
  signal: AbortSignal,
) {
  const id = randomUUID();
  const nodes = plan.nodes.map(({ id, type, referenceKey }): NodeSnapshot =>
    Object.freeze({ id, type, referenceKey, status: "pending" }),
  );
  let execution: Omit<ExecutionSnapshot, "nodes"> = {
    id,
    workspace,
    createdAt: now(),
    status: "pending",
  };
  const outputs: Record<string, string> = {};

  function snapshot(): ExecutionSnapshot {
    return Object.freeze({ ...execution, nodes: Object.freeze([...nodes]) });
  }

  function transition(
    next: Partial<ExecutionSnapshot> & Pick<ExecutionSnapshot, "status">,
  ) {
    if (!canTransitionExecution(execution.status, next.status))
      throw new Error("Invalid execution transition");
    execution = { ...execution, ...next };
  }

  function transitionNode(
    index: number,
    next: Partial<NodeSnapshot> & Pick<NodeSnapshot, "status">,
  ) {
    const previous = nodes[index];
    if (!previous || !canTransitionNode(previous.status, next.status))
      throw new Error("Invalid node transition");
    nodes[index] = Object.freeze({ ...previous, ...next });
  }

  async function workspaceIsCurrent() {
    try {
      return sameWorkspace(
        await resolveExecutionWorkspace(resolve, workspace.workspaceId),
        workspace,
      );
    } catch {
      return false;
    }
  }

  async function executeNode(node: PlannedNode): Promise<NodeExecutionResult> {
    const current = await workspaceIsCurrent();
    if (signal.aborted) return { status: "cancelled" };
    if (!current) return failed(node, "workspace");

    let outcome: NodeExecutionResult;
    try {
      const context = Object.freeze({
        executionId: id,
        workspace,
        inputs,
        outputs: Object.freeze({ ...outputs }),
      });
      outcome = validateOutcome(
        node,
        await dispatch(executors, node, context, signal),
      );
    } catch {
      outcome = failed(node, "unexpected");
    }
    if (outcome.status === "failed" && outcome.failure.reason === "cleanup")
      return outcome;
    if (signal.aborted) return { status: "cancelled" };
    if (outcome.status !== "completed") return outcome;

    const stillCurrent = await workspaceIsCurrent();
    if (signal.aborted) return { status: "cancelled" };
    return stillCurrent ? outcome : failed(node, "workspace");
  }

  function skipPending(endedAt: string) {
    for (const [index, node] of nodes.entries()) {
      if (node.status === "pending")
        transitionNode(index, { status: "skipped", endedAt });
    }
  }

  async function run(): Promise<ExecutionSnapshot> {
    if (signal.aborted) {
      const endedAt = now();
      skipPending(endedAt);
      transition({ status: "cancelled", endedAt });
      return snapshot();
    }
    transition({ status: "running", startedAt: now() });
    let output = "";
    for (const [index, node] of plan.nodes.entries()) {
      transitionNode(index, { status: "running", startedAt: now() });
      const result = await executeNode(node);
      const outcome =
        signal.aborted &&
        !(result.status === "failed" && result.failure.reason === "cleanup")
          ? { status: "cancelled" as const }
          : result;
      const endedAt = now();
      if (outcome.status !== "completed") {
        transitionNode(index, { ...outcome, endedAt });
        skipPending(endedAt);
        transition({ ...outcome, endedAt });
        return snapshot();
      }
      transitionNode(index, { ...outcome, endedAt });
      if ("output" in outcome) {
        if (node.type === "Codex")
          outputs[node.referenceKey + ".output"] = outcome.output;
        if (node.type === "Output") output = outcome.output;
      }
    }
    transition({ status: "completed", endedAt: now(), output });
    return snapshot();
  }

  return { id, snapshot, run };
}
