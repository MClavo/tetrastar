import {
  parseDocument,
  parseMetadata,
  schemaVersion,
  type BlueprintDocument,
  type BlueprintMetadata,
} from "@tetrastar/blueprints";

const base = "/api/blueprints";
type Version = Pick<BlueprintMetadata, "id" | "revision">;

function item(id: string) {
  if (id === "." || id === "..") throw new Error("Invalid blueprint ID.");
  return base + "/" + encodeURIComponent(id);
}

export class DocumentError extends Error {}

async function request(path: string, method = "GET", body?: unknown) {
  const response = await fetch(path, {
    method,
    signal: AbortSignal.timeout(30000),
    ...(body === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  if (response.status === 409)
    throw new DocumentError(
      "Revision conflict. Another window changed this blueprint. Reopen it from the library to load the latest version. Discarding changes will lose your local edits.",
    );
  if (response.status === 404)
    throw new DocumentError(
      "Blueprint no longer exists. Reopen the library to refresh the list.",
    );
  if (response.status === 413)
    throw new DocumentError(
      "Blueprint exceeds the server’s 1 MiB request limit.",
    );
  if (response.status === 400)
    throw new DocumentError(
      "The server rejected the blueprint. Check its name and configuration.",
    );
  if (response.status === 422)
    throw new DocumentError("Unsupported blueprint version.");
  if (!response.ok)
    throw new DocumentError(
      "The local server could not complete the request. Check the backend and try again.",
    );
  return response;
}

export async function listDocuments() {
  const response = await request(base);
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new Error("Invalid list");
  const unavailable = Number(
    response.headers.get("Tetrastar-Unavailable-Blueprints"),
  );
  if (!Number.isSafeInteger(unavailable) || unavailable < 0)
    throw new Error("Invalid unavailable blueprint count");
  return { items: data.map(parseMetadata), unavailable };
}

export async function readDocument(id: string) {
  const document = parseDocument(await (await request(item(id))).json());
  if (document.id !== id) throw new Error("Unexpected blueprint");
  return document;
}

export async function writeDocument(
  draft: Pick<BlueprintDocument, "name" | "definition">,
  current: Version | null,
) {
  const body = { schemaVersion, ...draft };
  const response = current
    ? await request(item(current.id), "PUT", {
        ...body,
        expectedRevision: current.revision,
      })
    : await request(base, "POST", body);
  const saved = parseDocument(await response.json());
  if (
    (current && saved.id !== current.id) ||
    saved.revision !== (current?.revision ?? 0) + 1 ||
    saved.name !== draft.name ||
    JSON.stringify(saved.definition) !== JSON.stringify(draft.definition)
  )
    throw new Error("Unexpected save response");
  return saved;
}

export async function removeDocument({ id, revision }: Version) {
  const response = await request(item(id), "DELETE", {
    expectedRevision: revision,
  });
  if (response.status !== 204) throw new Error("Unexpected deletion response");
}
