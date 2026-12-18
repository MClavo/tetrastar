import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from "react";
import { checkDirectory, listWorkspaces } from "./api/workspaces";
import { registry, initialRegistry } from "./registry";

const WorkspaceRegistry = createContext<{
  state: typeof initialRegistry;
  dispatch: React.Dispatch<Parameters<typeof registry>[1]>;
} | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(registry, initialRegistry);
  const { generation } = state;
  useEffect(() => {
    if (!generation) return;
    let live = true;
    listWorkspaces()
      .then((items) => {
        if (!live) return;
        dispatch({ type: "listed", generation, rows: items });
        for (const { id } of items) {
          checkDirectory(id)
            .catch(() => ({
              available: false as const,
              reason: "Status unknown. Refresh to retry.",
            }))
            .then((status) => {
              if (live) dispatch({ type: "checked", generation, id, status });
            })
            .catch(console.error);
        }
      })
      .catch(() => {
        if (live) dispatch({ type: "failed", generation });
      });
    return () => {
      live = false;
    };
  }, [generation]);

  const value = useMemo(() => ({ state, dispatch }), [state]);
  return (
    <WorkspaceRegistry.Provider value={value}>
      {children}
    </WorkspaceRegistry.Provider>
  );
}

export function useWorkspaceRegistry() {
  const registry = useContext(WorkspaceRegistry);
  if (!registry) throw new Error("Missing workspace provider.");
  return registry;
}

export function useSelectedWorkspace() {
  const {
    state: { rows, selected, loading, failed },
  } = useWorkspaceRegistry();
  const current = rows.find((row) => row.id === selected);
  return loading || failed || !current?.status?.available
    ? undefined
    : {
        id: current.id,
        revision: current.revision,
        name: current.name,
        rootPath: current.rootPath,
      };
}
