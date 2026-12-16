import { useStore } from "zustand";
import type { BlueprintNode } from "@tetrastar/blueprints";
import { editor, type EditorView } from "./editor.store";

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
export const useConnectionError = () => useStore(editor, (s) => s.error);
