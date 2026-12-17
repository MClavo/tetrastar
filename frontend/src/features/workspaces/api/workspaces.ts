const base = "/api/workspaces";
const chooser = base + "/choose-directory";
const uuid =
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const reasons = new Map([
  ["invalid_path", "Enter an absolute directory path."],
  ["missing_directory", "Directory does not exist."],
  ["not_directory", "Path does not point to a directory."],
  ["permission_denied", "Directory access denied."],
  ["target_changed", "Saved path resolves to a different directory."],
  ["filesystem_error", "Could not check the directory."],
]);

export class WorkspaceError extends Error {}

function record(data: unknown): data is Record<string, unknown> {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}

function timestamp(value: unknown) {
  return (
    typeof value === "string" &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
  );
}

function absolutePath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^(?:\/|[a-z]:[\\/]|\\\\)/i.test(value) &&
    value.isWellFormed() &&
    !value.includes("\0")
  );
}

function metadata(data: unknown) {
  if (!record(data)) throw new Error("Invalid workspace");
  const { id, name, rootPath, revision, createdAt, updatedAt } = data;
  if (
    typeof id !== "string" ||
    !uuid.test(id) ||
    typeof name !== "string" ||
    !name.trim() ||
    name.includes("\0") ||
    !absolutePath(rootPath) ||
    typeof revision !== "number" ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !timestamp(createdAt) ||
    !timestamp(updatedAt)
  )
    throw new Error("Invalid workspace metadata");
  return { id, name, rootPath, revision };
}

export type Workspace = ReturnType<typeof metadata>;

function item(id: string) {
  if (!uuid.test(id)) throw new Error("Invalid workspace ID");
  return base + "/" + id;
}

async function request(path: string, method = "GET", body?: unknown) {
  const response = await fetch(path, {
    method,
    signal: AbortSignal.timeout(path === chooser ? 630_000 : 30_000),
    ...(body === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  if (response.status === 404)
    throw new WorkspaceError(
      "Workspace no longer exists. Return to the list and refresh.",
    );
  if (!response.ok) {
    const data: unknown = await response.json().catch(() => null);
    if (path === chooser && record(data)) {
      if (data.code === "directory_picker_busy")
        throw new WorkspaceError(
          "A folder chooser is already open on your desktop.",
        );
      if (data.code === "directory_picker_unavailable")
        throw new WorkspaceError(
          "Could not open the system folder chooser. Check that Tetrastar is running in a desktop session with a folder chooser installed.",
        );
    }
    if (response.status === 409) {
      if (record(data) && data.message === "Directory already registered.")
        throw new WorkspaceError(
          "Directory already registered. Choose another directory.",
        );
      throw new WorkspaceError(
        "Revision conflict. Copy any edits you want to keep, then cancel and refresh the list.",
      );
    }
    const reason =
      record(data) && typeof data.code === "string" && reasons.get(data.code);
    if (reason) throw new WorkspaceError(reason);
    if (response.status === 400)
      throw new WorkspaceError(
        "Check the display name and absolute directory path.",
      );
    throw new Error("Workspace request failed");
  }
  if (
    response.status !==
    (method === "POST" && path === base ? 201 : method === "DELETE" ? 204 : 200)
  )
    throw new Error("Unexpected workspace response");
  return response;
}

export async function listWorkspaces() {
  const data: unknown = await (await request(base)).json();
  if (!Array.isArray(data)) throw new Error("Invalid workspace list");
  const rows = data.map(metadata);
  if (new Set(rows.map((row) => row.id)).size !== rows.length)
    throw new Error("Duplicate workspace ID");
  return rows;
}

export async function chooseDirectory() {
  const data: unknown = await (await request(chooser, "POST", {})).json();
  if (!record(data) || (data.rootPath !== null && !absolutePath(data.rootPath)))
    throw new Error("Invalid directory selection");
  return data.rootPath;
}

export async function checkDirectory(id: string) {
  const data: unknown = await (await request(item(id) + "/status")).json();
  if (record(data)) {
    if (data.available === true) return { available: true } as const;
    if (
      data.available === false &&
      typeof data.code === "string" &&
      typeof data.message === "string"
    ) {
      const reason = reasons.get(data.code);
      if (reason) return { available: false, reason } as const;
    }
  }
  throw new Error("Invalid directory status");
}

export async function saveWorkspace(
  draft: Pick<Workspace, "name" | "rootPath">,
  current?: Workspace,
) {
  const response = current
    ? await request(item(current.id), "PUT", {
        ...draft,
        expectedRevision: current.revision,
      })
    : await request(base, "POST", draft);
  const saved = metadata(await response.json());
  if (
    (current && saved.id !== current.id) ||
    saved.revision !== (current?.revision ?? 0) + 1 ||
    saved.name !== draft.name
  )
    throw new Error("Unexpected workspace save response");
  return saved;
}

export async function deleteWorkspace(target: Workspace) {
  await request(item(target.id), "DELETE", {
    expectedRevision: target.revision,
  });
}
