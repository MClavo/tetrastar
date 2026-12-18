import { createStore } from "zustand/vanilla";
import { immer } from "zustand/middleware/immer";
import type { ExecutionSnapshot } from "../api/executions";

type Execution = {
  run: { id: string; workspaceName: string; blueprintName: string } | null;
  snapshot: ExecutionSnapshot | null;
  synchronization: "polling" | "paused" | "missing" | "finished";
  starting: boolean;
};

export const execution = createStore<Execution>()(
  immer(() => ({
    run: null,
    snapshot: null,
    synchronization: "finished",
    starting: false,
  })),
);
