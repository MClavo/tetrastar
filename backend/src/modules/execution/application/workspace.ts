import type { ExecutionWorkspace } from "../domain/runtime.ts";

export type ResolveExecutionWorkspace = (id: string) => Promise<{
  id: string;
  revision: number;
  workingDirectory: string;
}>;

export function sameWorkspace(
  actual: ExecutionWorkspace,
  expected: ExecutionWorkspace,
): boolean {
  return (
    actual.workspaceId === expected.workspaceId &&
    actual.workspaceRevision === expected.workspaceRevision &&
    actual.workingDirectory === expected.workingDirectory
  );
}

export async function resolveExecutionWorkspace(
  resolve: ResolveExecutionWorkspace,
  id: string,
): Promise<ExecutionWorkspace> {
  const {
    id: workspaceId,
    revision: workspaceRevision,
    workingDirectory,
  } = await resolve(id);
  return Object.freeze({ workspaceId, workspaceRevision, workingDirectory });
}
