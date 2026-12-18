import { type BlueprintMetadata } from "@tetrastar/blueprints";
import {
  readDocument,
  writeDocument,
  removeDocument,
  DocumentError,
} from "../api/documents";
import { extractDraft, restoreDocument } from "./editor.actions";
import { editor, initialEditor, snapshot } from "./editor.store";

export function hasChanges() {
  const state = editor.getState();
  return snapshot(state) !== state.baseline;
}

// One operation per draft. Replacing the draft invalidates every continuation.
async function run(
  operation: "Saving" | "Opening" | "Deleting",
  task: (current: () => boolean) => Promise<boolean>,
) {
  const { pending, generation } = editor.getState();
  if (pending) return false;
  const current = () => editor.getState().generation === generation;
  editor.setState({ pending: operation });
  try {
    return await task(current);
  } catch (error) {
    if (!current()) return false;
    throw error;
  } finally {
    if (current()) editor.setState({ pending: null });
  }
}

export function saveDocument() {
  return run("Saving", async (current) => {
    const state = editor.getState();
    const baseline = snapshot(state);
    if (state.saved && baseline === state.baseline) return true;
    const { id, revision } = await writeDocument(extractDraft(), state.saved);
    if (!current()) return false;
    editor.setState({ saved: { id, revision }, baseline });
    return !hasChanges();
  });
}

export async function switchDocument(
  id: string | null,
  decision?: "save" | "discard",
) {
  const start = editor.getState();
  if (start.pending) return false;
  if (hasChanges()) {
    if (!decision) return false;
    if (decision === "save") {
      if (!(await saveDocument())) return false;
      const latest = editor.getState();
      if (
        latest.generation !== start.generation ||
        latest.pending ||
        hasChanges()
      )
        return false;
    }
  }
  const state = editor.getState();
  if (id === null) {
    editor.setState(initialEditor(state.generation + 1), true);
    return true;
  }
  return run("Opening", async (current) => {
    const document = await readDocument(id);
    if (!current() || snapshot(editor.getState()) !== snapshot(state))
      return false;
    restoreDocument(document);
    return true;
  });
}

export function deleteDocument(target: BlueprintMetadata) {
  return run("Deleting", async (current) => {
    const state = editor.getState();
    const active = state.saved?.id === target.id;
    // A freshly listed revision must never bypass the open draft's revision.
    if (active && state.saved?.revision !== target.revision)
      throw new DocumentError(
        "Revision conflict. Reopen this blueprint before deleting it.",
      );
    await removeDocument(target);
    if (!current()) return false;
    if (active) {
      if (snapshot(editor.getState()) !== snapshot(state)) {
        editor.setState({ saved: null, baseline: "" });
      } else editor.setState(initialEditor(state.generation + 1), true);
    }
    return true;
  });
}

export function readRunnableBlueprint() {
  const { saved, pending } = editor.getState();
  return saved && !pending && !hasChanges() ? { ...saved } : null;
}
