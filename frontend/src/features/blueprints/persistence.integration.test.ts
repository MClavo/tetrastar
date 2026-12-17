import { assert, beforeEach, afterEach, expect, it, vi } from "vitest";
import { schemaVersion, type BlueprintDocument } from "@tetrastar/blueprints";
import {
  addNode,
  deleteElement,
  deleteDocument,
  extractDraft,
  hasChanges,
  renameBlueprint,
  restoreDocument,
  saveDocument,
  saveVariable,
  selectElement,
  setPrompt,
  showConnectionError,
  switchDocument,
  updateLayout,
} from "./state";

const http = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
beforeEach(async () => {
  http.mockReset();
  vi.stubGlobal("fetch", http);
  await switchDocument(null, "discard");
});
afterEach(() => vi.unstubAllGlobals());

function document(id = "one", revision = 1): BlueprintDocument {
  return {
    ...extractDraft(),
    id,
    revision,
    schemaVersion,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
}

const position = { x: 10, y: 15 };

it("compares only persistent fields and recognizes reversions", () => {
  expect(hasChanges()).toBe(false);
  const id = addNode("Codex", position);
  const input = addNode("Input", position);
  assert(id && input);
  saveVariable(input, { name: "topic", description: "", required: false });
  restoreDocument(document());
  selectElement(id, true);
  showConnectionError("Transient");
  updateLayout(id, { dragging: true, dimensions: { width: 50, height: 80 } });
  expect(hasChanges()).toBe(false);
  updateLayout(id, { position: { x: 50, y: 15 } });
  expect(hasChanges()).toBe(true);
  updateLayout(id, { position });
  expect(hasChanges()).toBe(false);
  saveVariable(
    input,
    { name: "topic", required: false, description: "" },
    "topic",
  );
  expect(hasChanges()).toBe(false);
  setPrompt(id, "Changed");
  expect(hasChanges()).toBe(true);
  setPrompt(id, "");
  expect(hasChanges()).toBe(false);
  const retired = addNode("Output", position);
  assert(retired);
  deleteElement(retired);
  expect(hasChanges()).toBe(true);
});

it("creates once, keeps newer edits, and updates with the returned identity and revision", async () => {
  renameBlueprint("First");
  const initial = document();
  const deferred = Promise.withResolvers<Response>();
  http.mockReturnValueOnce(deferred.promise);
  const saving = switchDocument(null, "save");
  expect(await saveDocument()).toBe(false);
  expect(await switchDocument("another", "discard")).toBe(false);
  expect(http).toHaveBeenCalledTimes(1);
  expect(http).toHaveBeenCalledWith(
    "/api/blueprints",
    expect.objectContaining({ method: "POST" }),
  );
  renameBlueprint("Later");
  deferred.resolve(Response.json(initial, { status: 201 }));
  expect(await saving).toBe(false);
  expect(extractDraft().name).toBe("Later");
  expect(hasChanges()).toBe(true);
  http.mockResolvedValueOnce(Response.json(document("one", 2)));
  expect(await saveDocument()).toBe(true);
  expect(http).toHaveBeenLastCalledWith(
    "/api/blueprints/one",
    expect.objectContaining({
      method: "PUT",
    }),
  );
  expect(http.mock.calls[1]?.[1].body).toContain('"expectedRevision":1');
  expect(hasChanges()).toBe(false);
});

it.each([409, 500])(
  "keeps the active draft on HTTP %i and cancels the requested transition",
  async (status) => {
    restoreDocument(document());
    renameBlueprint("Local");
    expect(await switchDocument("two")).toBe(false);
    expect(http).not.toHaveBeenCalled();
    http.mockResolvedValueOnce(new Response(null, { status }));
    await expect(switchDocument("two", "save")).rejects.toThrow(
      status === 409 ? /conflict/ : /server/,
    );
    expect(http).toHaveBeenCalledTimes(1);
    expect(extractDraft().name).toBe("Local");
    expect(hasChanges()).toBe(true);
    http.mockResolvedValueOnce(Response.json(document("one", 2)));
    expect(await saveDocument()).toBe(true);
  },
);

it("ignores a stale create even while a replacement document is saving", async () => {
  const first = document();
  const late = Promise.withResolvers<Response>();
  const next = Promise.withResolvers<Response>();
  http.mockReturnValueOnce(late.promise).mockReturnValueOnce(next.promise);
  const old = saveDocument();
  restoreDocument(document("two"));
  renameBlueprint("Other");
  const saving = saveDocument();
  late.resolve(Response.json(first));
  expect(await old).toBe(false);
  expect(await saveDocument()).toBe(false);
  expect(hasChanges()).toBe(true);
  next.resolve(Response.json(document("two", 2)));
  expect(await saving).toBe(true);
  expect(extractDraft().name).toBe("Other");
});

it("preserves edits during a read and rejects a mismatched response", async () => {
  const other = document("other");
  const late = Promise.withResolvers<Response>();
  http.mockReturnValueOnce(late.promise);
  const reading = switchDocument("other");
  renameBlueprint("Keep");
  late.resolve(Response.json(other));
  expect(await reading).toBe(false);
  http.mockResolvedValueOnce(Response.json(other));
  await expect(switchDocument("wrong", "discard")).rejects.toThrow();
  expect(extractDraft().name).toBe("Keep");
  expect(hasChanges()).toBe(true);
});

it("guards deletion with the active revision and leaves unrelated edits intact", async () => {
  restoreDocument(document());
  renameBlueprint("Mine");
  await expect(deleteDocument(document("one", 2))).rejects.toThrow(/conflict/);
  expect(http).not.toHaveBeenCalled();
  http.mockResolvedValueOnce(new Response(null, { status: 409 }));
  await expect(deleteDocument(document())).rejects.toThrow(/conflict/);
  http.mockResolvedValueOnce(new Response(null, { status: 204 }));
  await deleteDocument(document("two", 4));
  expect(http).toHaveBeenLastCalledWith(
    "/api/blueprints/two",
    expect.objectContaining({
      method: "DELETE",
      body: '{"expectedRevision":4}',
    }),
  );
  expect(extractDraft().name).toBe("Mine");
  expect(hasChanges()).toBe(true);
});

it("advances the revision without replacing graph edits during an update", async () => {
  const id = addNode("Codex", position);
  assert(id);
  restoreDocument(document("active", 3));
  setPrompt(id, "Submitted");
  const response = document("active", 4);
  const pending = Promise.withResolvers<Response>();
  http.mockReturnValueOnce(pending.promise);
  const saving = saveDocument();
  setPrompt(id, "Newer");
  updateLayout(id, { position: { x: 120, y: 20 } });
  pending.resolve(Response.json(response));
  expect(await saving).toBe(false);
  expect(extractDraft().definition.nodes[id]).toMatchObject({
    prompt: "Newer",
  });
  expect(extractDraft().definition.positions[id]).toEqual({ x: 120, y: 20 });
  expect(hasChanges()).toBe(true);
  http.mockResolvedValueOnce(Response.json(document("active", 5)));
  expect(await saveDocument()).toBe(true);
  expect(http.mock.calls[1]?.[1].body).toContain('"expectedRevision":4');
});

it("rejects a malformed save acknowledgement without adopting its identity", async () => {
  renameBlueprint("Original");
  http.mockResolvedValueOnce(Response.json({ ...document(), definition: {} }));
  await expect(saveDocument()).rejects.toThrow();
  expect(hasChanges()).toBe(true);
  http.mockResolvedValueOnce(Response.json(document("actual")));
  expect(await saveDocument()).toBe(true);
  expect(http.mock.calls[1]?.[1].method).toBe("POST");
});
