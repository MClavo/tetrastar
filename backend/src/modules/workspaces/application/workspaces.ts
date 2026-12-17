import { randomUUID } from "node:crypto";

export interface Workspace {
  id: string;
  name: string;
  rootPath: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceRepository {
  list(): Workspace[];
  find(id: string): Workspace | undefined;
  insert(workspace: Workspace): void;
  replace(workspace: Workspace, expectedRevision: number): boolean;
  remove(id: string, expectedRevision: number): boolean;
}

export class MissingWorkspace extends Error {}
export class RevisionConflict extends Error {}
export class DuplicateDirectory extends Error {}

const messages = {
  invalid_path: "Provide a valid absolute directory path.",
  missing_directory: "Directory does not exist.",
  not_directory: "Path does not point to a directory.",
  permission_denied: "Directory access denied.",
  target_changed: "Saved path resolves to a different directory.",
  filesystem_error: "Could not check the directory.",
};

export class DirectoryError extends Error {
  readonly code: keyof typeof messages;
  constructor(code: keyof typeof messages) {
    super(messages[code]);
    this.code = code;
  }
}

export function workspaceService(
  repository: WorkspaceRepository,
  resolveDirectory: (path: string) => Promise<string>,
) {
  function get(id: string) {
    const workspace = repository.find(id);
    if (!workspace) throw new MissingWorkspace();
    return workspace;
  }

  function current(id: string, revision: number) {
    const workspace = get(id);
    if (workspace.revision !== revision) throw new RevisionConflict();
    return workspace;
  }

  async function resolveExecutionContext(id: string) {
    const { rootPath, revision } = get(id);
    const workingDirectory = await resolveDirectory(rootPath);
    if (workingDirectory !== rootPath)
      throw new DirectoryError("target_changed");
    current(id, revision);
    return { id, revision, workingDirectory };
  }

  return {
    list: () => repository.list(),
    get,
    resolveExecutionContext,
    async status(id: string) {
      try {
        await resolveExecutionContext(id);
        return { available: true };
      } catch (error) {
        if (!(error instanceof DirectoryError)) throw error;
        return { available: false, code: error.code, message: error.message };
      }
    },
    async create(name: string, path: string) {
      const rootPath = await resolveDirectory(path);
      const now = new Date().toISOString();
      const workspace = {
        id: randomUUID(),
        name,
        rootPath,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };
      repository.insert(workspace);
      return workspace;
    },
    async update(
      id: string,
      expectedRevision: number,
      name: string,
      path?: string,
    ) {
      const previous = current(id, expectedRevision);
      if (expectedRevision === Number.MAX_SAFE_INTEGER)
        throw new RevisionConflict();
      const rootPath =
        path === undefined || path === previous.rootPath
          ? previous.rootPath
          : await resolveDirectory(path);
      const workspace = {
        ...previous,
        name,
        rootPath,
        revision: expectedRevision + 1,
        updatedAt: new Date().toISOString(),
      };
      if (!repository.replace(workspace, expectedRevision))
        throw new RevisionConflict();
      return workspace;
    },
    delete(id: string, expectedRevision: number) {
      current(id, expectedRevision);
      if (!repository.remove(id, expectedRevision))
        throw new RevisionConflict();
    },
  };
}
