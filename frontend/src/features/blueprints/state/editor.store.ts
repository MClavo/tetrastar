import { freeze, type Immutable } from "immer";
import { createStore } from "zustand/vanilla";
import { immer } from "zustand/middleware/immer";
import type { Blueprint, NodeType } from "../domain/blueprint";

type Layout = {
  position: { x: number; y: number };
  measured?: { width: number; height: number };
  dragging?: boolean;
};
type Editor = {
  blueprint: Blueprint;
  issued: Record<NodeType, number>;
  layout: Record<string, Layout>;
  selectedId: string | null;
  error: string | null;
};
export const editor = createStore<Editor>()(
  immer(() =>
    freeze(
      {
        blueprint: { name: "Untitled blueprint", nodes: {}, links: [] },
        issued: { Input: 0, Codex: 0, Output: 0 },
        layout: {},
        selectedId: null,
        error: null,
      },
      true,
    ),
  ),
);
export type EditorView = Immutable<Editor>;
