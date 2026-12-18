import {
  DirectoryError,
  MissingWorkspace,
  WorkspaceRevisionConflict,
  type workspaceService,
} from "../../workspaces/index.ts";
import { CodexError, type WorkspaceContext } from "./contracts.ts";

export type ResolveWorkspace = ReturnType<
  typeof workspaceService
>["resolveExecutionContext"];

export async function resolveWorkspace(
  resolve: ResolveWorkspace,
  workspaceId: string,
  ...expected: Array<WorkspaceContext | undefined>
) {
  const { id, revision, workingDirectory } = await resolve(workspaceId).catch(
    (error: unknown) => {
      if (
        (error instanceof DirectoryError &&
          error.code !== "filesystem_error") ||
        error instanceof MissingWorkspace ||
        error instanceof WorkspaceRevisionConflict
      )
        throw new CodexError("workspace");
      throw error;
    },
  );
  if (
    id !== workspaceId ||
    expected.some(
      (context) =>
        context &&
        (context.workspaceId !== id ||
          context.workspaceRevision !== revision ||
          context.workingDirectory !== workingDirectory),
    )
  )
    throw new CodexError("workspace");
  return Object.freeze({
    workspaceId: id,
    workspaceRevision: revision,
    workingDirectory,
  });
}
