import type { InputValidationFailure, ReferenceValues } from "./inputs.ts";
import type { PlannedNode, PlanningFailure } from "./plan.ts";

export type ExecutionStatus =
  "pending" | "running" | "completed" | "failed" | "cancelled";
export type NodeExecutionStatus = ExecutionStatus | "skipped";

export function canTransitionExecution(
  from: ExecutionStatus,
  to: ExecutionStatus,
): boolean {
  if (from === "pending") return to === "running" || to === "cancelled";
  return (
    from === "running" &&
    (to === "completed" || to === "failed" || to === "cancelled")
  );
}

export function canTransitionNode(
  from: NodeExecutionStatus,
  to: NodeExecutionStatus,
): boolean {
  if (from === "skipped") return false;
  if (to === "skipped") return from === "pending";
  return canTransitionExecution(from, to);
}

export type ExecutionWorkspace = Readonly<{
  workspaceId: string;
  workspaceRevision: number;
  workingDirectory: string;
}>;

export type ExecutionContext = Readonly<{
  executionId: string;
  workspace: ExecutionWorkspace;
  inputs: ReferenceValues;
  outputs: ReferenceValues;
}>;

const nodeFailureMessages = {
  unresolved_reference:
    "The template contains an unresolved or malformed reference.",
  template_too_large: "The rendered template exceeds the execution size limit.",
  workspace: "The execution workspace is unavailable or has changed.",
  codex: "The Codex session or turn failed.",
  cleanup: "The Codex session could not be closed.",
  invalid_executor_result: "The node executor returned an invalid result.",
  unexpected: "The node executor failed unexpectedly.",
} as const;

export type NodeExecutionFailure = Readonly<{
  code: "node_failed";
  nodeId: string;
  reason: keyof typeof nodeFailureMessages;
  message: string;
}>;

export function isNodeFailureReason(
  value: unknown,
): value is NodeExecutionFailure["reason"] {
  return typeof value === "string" && Object.hasOwn(nodeFailureMessages, value);
}

export function nodeFailure(
  nodeId: string,
  reason: NodeExecutionFailure["reason"],
): NodeExecutionFailure {
  return Object.freeze({
    code: "node_failed",
    nodeId,
    reason,
    message: nodeFailureMessages[reason],
  });
}

export type AdmissionFailure =
  | PlanningFailure
  | InputValidationFailure
  | Readonly<{
      code:
        | "execution_busy"
        | "execution_closed"
        | "workspace_missing"
        | "workspace_unavailable"
        | "workspace_changed"
        | "invalid_request"
        | "internal_error";
    }>;

export type ExecutionFailure = AdmissionFailure | NodeExecutionFailure;

export type NodeSnapshot = Readonly<{
  id: string;
  type: PlannedNode["type"];
  referenceKey: string;
  status: NodeExecutionStatus;
  startedAt?: string;
  endedAt?: string;
  output?: string;
  failure?: NodeExecutionFailure;
}>;

export type ExecutionSnapshot = Readonly<{
  id: string;
  status: ExecutionStatus;
  workspace: ExecutionWorkspace;
  createdAt: string;
  startedAt?: string;
  endedAt?: string;
  nodes: readonly NodeSnapshot[];
  output?: string;
  failure?: NodeExecutionFailure;
}>;

export type NodeExecutionResult<Node extends PlannedNode = PlannedNode> =
  | (Node extends { type: "Input" }
      ? Readonly<{ status: "completed" }>
      : Readonly<{ status: "completed"; output: string }>)
  | Readonly<{ status: "failed"; failure: NodeExecutionFailure }>
  | Readonly<{ status: "cancelled" }>;

export type NodeExecutor<Node extends PlannedNode = PlannedNode> = (
  node: Node,
  context: ExecutionContext,
  signal: AbortSignal,
) => Promise<NodeExecutionResult<Node>>;
