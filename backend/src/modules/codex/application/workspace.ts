import type { workspaceService } from "../../workspaces/index.ts";
import { CodexError, type WorkspaceContext } from "./contracts.ts";

export type ResolveWorkspace = ReturnType<
  typeof workspaceService
>["resolveExecutionContext"];

export async function resolveWorkspace(
  resolve: ResolveWorkspace,
  workspaceId: string,
  expected?: WorkspaceContext,
) {
  const { id, revision, workingDirectory } = await resolve(workspaceId);
  if (
    id !== workspaceId ||
    (expected &&
      (expected.workspaceId !== id ||
        expected.workspaceRevision !== revision ||
        expected.workingDirectory !== workingDirectory))
  )
    throw new CodexError("workspace");
  return Object.freeze({
    workspaceId: id,
    workspaceRevision: revision,
    workingDirectory,
  });
}
