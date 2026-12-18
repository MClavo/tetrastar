import { useContext } from "react";
import { RunStatus } from "@/features/execution";
import { CanvasRunStatuses } from "./canvas-run-statuses";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  ArrowRightToLine,
  ArrowRightFromLine,
  Terminal,
  TextAlignStart,
} from "lucide-react";
import type { NodeType } from "@tetrastar/blueprints";
import type { FlowNode } from "./flow";

const identities = {
  Input: {
    icon: ArrowRightFromLine,
    color: "bg-node-input/14 text-node-input",
    description: "Start the blueprint",
  },
  Codex: {
    icon: Terminal,
    color: "bg-node-codex/16 text-node-codex",
    description: "Define a task",
  },
  Output: {
    icon: ArrowRightToLine,
    color: "bg-node-output/14 text-node-output",
    description: "Return the result",
  },
};

export function NodeIcon({ type }: { type: NodeType }) {
  const { icon: Icon, color } = identities[type];
  return (
    <span
      aria-hidden="true"
      className={`grid size-8 shrink-0 place-items-center rounded-lg ${color}`}
    >
      <Icon className="size-4.5" strokeWidth={2.25} />
    </span>
  );
}

export function NodeIdentity({ type }: { type: NodeType }) {
  return (
    <>
      <NodeIcon type={type} />
      <span className="text-left">
        {type}
        <span className="block text-xs font-normal text-muted-foreground">
          {identities[type].description}
        </span>
      </span>
    </>
  );
}

// Keep drop offsets and click placement aligned with the node header.
export const nodeWidth = 184;
export const headerHeight = 60;

export function CanvasNode({ data: { node, label } }: NodeProps<FlowNode>) {
  const status = useContext(CanvasRunStatuses).get(node.id);
  return (
    <div style={{ width: nodeWidth }}>
      <div
        className="relative flex items-center gap-2.5 px-3.5"
        style={{ height: headerHeight }}
      >
        {node.type !== "Input" && (
          <Handle
            type="target"
            position={Position.Left}
            aria-label="Incoming port"
          />
        )}

        <NodeIcon type={node.type} />
        <div className="min-w-0">
          <div className="truncate text-base font-semibold" title={label}>
            {label}
          </div>
          {node.name.trim() !== node.type && (
            <div className="text-xs text-muted-foreground">{node.type}</div>
          )}
        </div>
        {node.type !== "Output" && (
          <Handle
            type="source"
            position={Position.Right}
            aria-label="Outgoing port"
          />
        )}
      </div>
      {status && (
        <div className="mx-3.5 mb-2">
          <RunStatus status={status} />
        </div>
      )}
      {node.type === "Codex" && (
        <div className="mx-2.5 mb-2.5 flex items-start gap-1.5 rounded-md bg-muted px-2 py-1.5 text-xs leading-4.5 text-muted-foreground">
          <TextAlignStart
            aria-hidden="true"
            className="mt-0.5 size-3.5 shrink-0"
          />
          <span className="line-clamp-2 wrap-anywhere">
            {node.prompt.trim() || "No prompt set"}
          </span>
        </div>
      )}
    </div>
  );
}
