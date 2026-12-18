import { useStore } from "zustand";
import { execution } from "./execution.store";
import type { Version } from "../api/executions";

export const useRun = () => useStore(execution, (s) => s.run);
export const useSnapshot = () => useStore(execution, (s) => s.snapshot);
export const useStarting = () => useStore(execution, (s) => s.starting);
export const useSynchronization = () =>
  useStore(execution, (s) => s.synchronization);

export function useMatchingNodes(version: Version | null) {
  return useStore(execution, ({ snapshot }) =>
    snapshot &&
    version &&
    snapshot.blueprint.id === version.id &&
    snapshot.blueprint.revision === version.revision
      ? snapshot.nodes
      : undefined,
  );
}
