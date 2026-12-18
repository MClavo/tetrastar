import {
  MissingWorkspace,
  WorkspaceRevisionConflict,
} from "../../workspaces/index.ts";
import { validateExecutionInputs } from "../domain/inputs.ts";
import { buildExecutionPlan } from "../domain/plan.ts";
import type {
  AdmissionFailure,
  ExecutionSnapshot,
  ExecutionWorkspace,
  NodeSnapshot,
} from "../domain/runtime.ts";
import type { NodeExecutors } from "./executors.ts";
import { sequentialRun } from "./runner.ts";
import {
  resolveExecutionWorkspace,
  type ResolveExecutionWorkspace,
} from "./workspace.ts";

export type ExecutionRequest = Readonly<{
  definition: unknown;
  blueprint?: BlueprintRevision;
  inputs: unknown;
  workspaceId: string;
  workspaceRevision: number;
}>;

type BlueprintRevision = Readonly<{ id: string; revision: number }>;

type PublicNodeSnapshot = Readonly<
  Pick<NodeSnapshot, "id" | "type" | "referenceKey" | "status"> & {
    startedAt: NodeSnapshot["startedAt"];
    endedAt: NodeSnapshot["endedAt"];
    failure: NodeSnapshot["failure"];
  }
>;

type PublicExecutionSnapshot = Omit<ExecutionSnapshot, "workspace" | "nodes"> &
  Readonly<{
    blueprint: BlueprintRevision;
    workspace: Readonly<{ id: string; revision: number }>;
    nodes: readonly PublicNodeSnapshot[];
  }>;

function publicSnapshot(
  snapshot: ExecutionSnapshot,
  blueprint: BlueprintRevision,
): PublicExecutionSnapshot {
  const { workspace, nodes, ...state } = snapshot;
  return Object.freeze({
    ...state,
    blueprint,
    workspace: Object.freeze({
      id: workspace.workspaceId,
      revision: workspace.workspaceRevision,
    }),
    nodes: Object.freeze(
      nodes.map(
        ({ id, type, referenceKey, status, startedAt, endedAt, failure }) =>
          Object.freeze({
            id,
            type,
            referenceKey,
            status,
            startedAt,
            endedAt,
            failure,
          }),
      ),
    ),
  });
}

const terminalLimit = 20;
type Rejected = Readonly<{ ok: false; failure: AdmissionFailure }>;
export type StartResult =
  | Readonly<{ ok: true; id: string; completion: Promise<ExecutionSnapshot> }>
  | Rejected;

function rejected(
  code: Exclude<
    AdmissionFailure["code"],
    "invalid_definition" | "not_ready" | "invalid_inputs"
  >,
): Rejected {
  return { ok: false, failure: { code } };
}

type ActiveExecution = {
  controller: AbortController;
  settled: Promise<void>;
  blueprint?: BlueprintRevision;
  run?: ReturnType<typeof sequentialRun>;
};

export function executionService(
  resolve: ResolveExecutionWorkspace,
  executors: NodeExecutors,
) {
  let closed = false;
  const terminal = new Map<string, PublicExecutionSnapshot>();
  let active: ActiveExecution | undefined;

  async function prepare(request: ExecutionRequest, signal: AbortSignal) {
    const { definition, inputs, workspaceId, workspaceRevision } = request;
    if (
      typeof workspaceId !== "string" ||
      !workspaceId ||
      !Number.isSafeInteger(workspaceRevision) ||
      workspaceRevision < 1
    )
      return rejected("invalid_request");

    const planned = buildExecutionPlan(definition);
    if (!planned.ok) return planned;
    const validated = validateExecutionInputs(planned.plan, inputs);
    if (!validated.ok) return validated;

    let workspace: ExecutionWorkspace;
    try {
      workspace = await resolveExecutionWorkspace(resolve, workspaceId);
    } catch (error) {
      if (closed) return rejected("execution_closed");
      if (error instanceof MissingWorkspace)
        return rejected("workspace_missing");
      if (error instanceof WorkspaceRevisionConflict)
        return rejected("workspace_changed");
      return rejected("workspace_unavailable");
    }
    if (closed) return rejected("execution_closed");
    if (
      workspace.workspaceId !== workspaceId ||
      workspace.workspaceRevision !== workspaceRevision
    )
      return rejected("workspace_changed");

    const run = sequentialRun(
      planned.plan,
      validated.bindings,
      workspace,
      resolve,
      executors,
      signal,
    );
    return { ok: true, run } as const;
  }

  async function start(request: ExecutionRequest): Promise<StartResult> {
    if (closed) return rejected("execution_closed");
    if (active) return rejected("execution_busy");

    const settled = Promise.withResolvers<void>();
    const controller = new AbortController();
    const slot: ActiveExecution = { controller, settled: settled.promise };
    active = slot;
    function release() {
      active = undefined;
      settled.resolve();
    }

    try {
      const prepared = await prepare(request, controller.signal);
      if (!prepared.ok) {
        release();
        return prepared;
      }
      const { run } = prepared;
      slot.run = run;
      const blueprint =
        request.blueprint && Object.freeze({ ...request.blueprint });
      if (blueprint) slot.blueprint = blueprint;
      const completion = Promise.resolve()
        .then(run.run)
        .then((snapshot) => {
          if (blueprint) {
            terminal.set(run.id, publicSnapshot(snapshot, blueprint));
            const oldest = terminal.keys().next().value;
            if (terminal.size > terminalLimit && oldest)
              terminal.delete(oldest);
          }
          return snapshot;
        })
        .finally(release);
      // The service observes completion even when an internal caller drops its handle.
      void completion.catch(() => {});
      return { ok: true, id: run.id, completion };
    } catch {
      release();
      return rejected("internal_error");
    }
  }

  return {
    start,
    get(id: string) {
      if (active?.run?.id === id && active.blueprint)
        return publicSnapshot(active.run.snapshot(), active.blueprint);
      return terminal.get(id);
    },
    current: () => active?.run?.snapshot(),
    close() {
      closed = true;
      active?.controller.abort();
      return active?.settled ?? Promise.resolve();
    },
  };
}
