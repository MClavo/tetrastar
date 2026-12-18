import { createContext } from "react";
import type { NodeStatus } from "@/features/execution";

export const CanvasRunStatuses = createContext<ReadonlyMap<string, NodeStatus>>(
  new Map(),
);
