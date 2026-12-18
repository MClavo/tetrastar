import { z } from "zod";

const status = z.enum([
  "pending",
  "running",
  "completed",
  "failed",
  "cancelled",
]);
const nodeStatus = z.enum([...status.options, "skipped"]);
const failure = z.object({
  code: z.literal("node_failed"),
  nodeId: z.string(),
  reason: z.string(),
  message: z.string(),
});
const version = z.object({
  id: z.uuid(),
  revision: z.number().int().positive(),
});
const snapshot = z.object({
  id: z.uuid(),
  blueprint: version,
  workspace: version,
  status,
  createdAt: z.iso.datetime(),
  startedAt: z.iso.datetime().optional(),
  endedAt: z.iso.datetime().optional(),
  nodes: z.array(
    z.object({
      id: z.string(),
      type: z.enum(["Input", "Codex", "Output"]),
      referenceKey: z.string(),
      status: nodeStatus,
      startedAt: z.iso.datetime().optional(),
      endedAt: z.iso.datetime().optional(),
      failure: failure.optional(),
    }),
  ),
  output: z.string().optional(),
  failure: failure.optional(),
});
const issue = z.object({
  code: z.string(),
  message: z.string().optional(),
  nodeId: z.string().optional(),
  variable: z.string().optional(),
});
const errorBody = z.object({
  code: z.string(),
  message: z.string(),
  issues: z.array(issue).optional(),
});

export type ExecutionSnapshot = z.infer<typeof snapshot>;
export type NodeStatus = z.infer<typeof nodeStatus>;
export type Version = z.infer<typeof version>;
export type ExecutionIssue = z.infer<typeof issue>;
export type RunRequest = {
  blueprintId: string;
  blueprintRevision: number;
  workspaceId: string;
  workspaceRevision: number;
  inputs: { name: string; value: string }[];
};

export class ExecutionError extends Error {
  readonly code: string;
  readonly issues: readonly ExecutionIssue[];

  constructor(
    code: string,
    message: string,
    issues: readonly ExecutionIssue[] = [],
  ) {
    super(message);
    this.code = code;
    this.issues = issues;
  }
}

async function request(
  path: string,
  method: "POST" | "GET",
  signal?: AbortSignal,
  body?: RunRequest,
): Promise<unknown> {
  const timeout = AbortSignal.timeout(30_000);
  const response = await fetch(path, {
    method,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: "no-store",
    ...(body && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const data: unknown = await response.json();
  if (!response.ok) {
    const { code, message, issues } = errorBody.parse(data);
    throw new ExecutionError(code, message, issues);
  }
  return data;
}

const accepted = z.object({ id: z.uuid() });

export async function postExecution(body: RunRequest) {
  return accepted.parse(
    await request("/api/executions", "POST", undefined, body),
  );
}

export async function readExecution(id: string, signal: AbortSignal) {
  const result = snapshot.parse(
    await request("/api/executions/" + encodeURIComponent(id), "GET", signal),
  );
  if (result.id !== id) throw new Error("Unexpected execution ID.");
  return result;
}
