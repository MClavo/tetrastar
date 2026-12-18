import { useMemo } from "react";
import { useStore } from "zustand";
import type { BlueprintNode } from "@tetrastar/blueprints";
import { editor, snapshot, type EditorView } from "./editor.store";

export const useBlueprintName = () => useStore(editor, (s) => s.blueprint.name);
export const useNodes = (): EditorView["blueprint"]["nodes"] =>
  useStore(editor, (s) => s.blueprint.nodes);
export const useLinks = (): EditorView["blueprint"]["links"] =>
  useStore(editor, (s) => s.blueprint.links);
export const useLayout = (): EditorView["layout"] =>
  useStore(editor, (s) => s.layout);
export const useSelectedId = () => useStore(editor, (s) => s.selectedId);
export const useSelectedNode = (): Readonly<BlueprintNode> | undefined =>
  useStore(editor, (s) =>
    s.selectedId ? s.blueprint.nodes[s.selectedId] : undefined,
  );
export const useEditorError = () => useStore(editor, (s) => s.error);

export const useGeneration = () => useStore(editor, (s) => s.generation);
export const useSavedId = () => useStore(editor, (s) => s.saved?.id);
export const usePending = () => useStore(editor, (s) => s.pending);
export function useDirty() {
  const blueprint = useStore(editor, (s) => s.blueprint);
  const layout = useStore(editor, (s) => s.layout);
  const issued = useStore(editor, (s) => s.issued);
  const baseline = useStore(editor, (s) => s.baseline);
  return useMemo(
    () => snapshot({ blueprint, layout, issued }) !== baseline,
    [blueprint, layout, issued, baseline],
  );
}

export const useSavedVersion = () => useStore(editor, (s) => s.saved);
