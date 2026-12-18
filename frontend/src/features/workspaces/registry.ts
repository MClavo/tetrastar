import type { Workspace, checkDirectory } from "./api/workspaces";

type Status = Awaited<ReturnType<typeof checkDirectory>>;
type Row = Workspace & { status?: Status };
interface Registry {
  rows: Row[];
  selected: string | null;
  generation: number;
  loading: boolean;
  failed: boolean;
}

export const initialRegistry: Registry = {
  rows: [],
  selected: null,
  generation: 0,
  loading: false,
  failed: false,
};

type Action =
  | { type: "refresh" }
  | { type: "listed"; generation: number; rows: Workspace[] }
  | { type: "failed"; generation: number }
  | { type: "checked"; generation: number; id: string; status: Status }
  | { type: "select"; id: string | null }
  | { type: "saved"; workspace: Workspace }
  | { type: "deleted"; id: string };

function replace(state: Registry, rows: Row[]) {
  return {
    ...state,
    rows,
    selected: rows.some((row) => row.id === state.selected)
      ? state.selected
      : null,
  };
}

// Only a matching refresh may update the list or its directory observations.
// Writes invalidate outstanding reads without capturing an earlier selection.
export function registry(state: Registry, action: Action): Registry {
  if ("generation" in action && action.generation !== state.generation)
    return state;
  switch (action.type) {
    case "refresh":
      return {
        ...state,
        generation: state.generation + 1,
        loading: true,
        failed: false,
      };
    case "failed":
      return { ...state, loading: false, failed: true };
    case "listed": {
      const current = state.rows.find((row) => row.id === state.selected);
      return {
        ...state,
        loading: false,
        rows: action.rows,
        selected: action.rows.some(
          (row) =>
            row.id === state.selected && row.rootPath === current?.rootPath,
        )
          ? state.selected
          : null,
      };
    }
    case "checked":
      return {
        ...state,
        rows: state.rows.map((row) =>
          row.id === action.id ? { ...row, status: action.status } : row,
        ),
      };
    case "select":
      if (
        action.id !== null &&
        (state.loading ||
          state.failed ||
          !state.rows.some(
            (row) => row.id === action.id && row.status?.available,
          ))
      )
        return state;
      return { ...state, selected: action.id };
    case "saved":
      return registry(
        replace(state, [
          action.workspace,
          ...state.rows.filter((row) => row.id !== action.workspace.id),
        ]),
        { type: "refresh" },
      );
    case "deleted":
      return registry(
        replace(
          state,
          state.rows.filter((row) => row.id !== action.id),
        ),
        { type: "refresh" },
      );
  }
}
