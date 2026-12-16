import { freeze, type Immutable } from "immer";
import { createStore } from "zustand/vanilla";
import { immer } from "zustand/middleware/immer";
import type {
  BlueprintDefinition,
  BlueprintDocument,
} from "@tetrastar/blueprints";

type Layout = {
  position: BlueprintDefinition["positions"][string];
  measured?: { width: number; height: number };
  dragging?: boolean;
};
type Editor = {
  blueprint: Pick<BlueprintDocument, "name"> &
    Pick<BlueprintDefinition, "nodes" | "links">;
  issued: BlueprintDefinition["issued"];
  layout: Record<string, Layout>;
  generation: number;
  saved: Pick<BlueprintDocument, "id" | "revision"> | null;
  baseline: string;
  pending: "Saving" | "Opening" | "Deleting" | null;
  selectedId: string | null;
  error: string | null;
};

type Contents = Pick<Editor, "blueprint" | "issued" | "layout">;

export function projectDraft({
  blueprint: { name, nodes, links },
  issued,
  layout,
}: Contents) {
  const positions = Object.fromEntries(
    Object.entries(layout).map(([id, item]) => [id, item.position]),
  );
  return { name, definition: { nodes, links, positions, issued } };
}

export function snapshot(contents: Contents) {
  return JSON.stringify(projectDraft(contents));
}

export function initialEditor(
  generation: number,
  contents: Contents = {
    blueprint: { name: "Untitled blueprint", nodes: {}, links: [] },
    issued: { Input: 0, Codex: 0, Output: 0 },
    layout: {},
  },
  saved: Editor["saved"] = null,
): Editor {
  return freeze(
    {
      ...contents,
      generation,
      saved,
      baseline: snapshot(contents),
      pending: null,
      selectedId: null,
      error: null,
    },
    true,
  );
}

export const editor = createStore<Editor>()(immer(() => initialEditor(0)));
export type EditorView = Immutable<Editor>;
