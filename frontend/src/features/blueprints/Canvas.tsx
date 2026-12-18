import { useMemo, useState } from "react";
import {
  Background,
  Panel,
  ReactFlow,
  useReactFlow,
  useViewport,
} from "@xyflow/react";
import { CircleAlert, Scan, Minus, Plus, X } from "lucide-react";
import { IconButton } from "@/shared/components/ui/icon-button";
import { Button } from "@/shared/components/ui/button";
import {
  showConnectionError,
  useEditorError,
  useSelectedId,
  useDirty,
  useSavedVersion,
} from "./state";
import {
  flowId,
  onConnect,
  onEdgesChange,
  onNodesChange,
  useFlowGraph,
} from "./flow";
import { CanvasNode, NodeIcon } from "./Nodes";

import { useMatchingNodes } from "@/features/execution";
import { CanvasRunStatuses } from "./canvas-run-statuses";

const nodeTypes = { blueprint: CanvasNode };

function focusElement({ currentTarget }: React.MouseEvent<Element>) {
  if (
    currentTarget instanceof HTMLElement ||
    currentTarget instanceof SVGElement
  )
    currentTarget.focus();
}

function Navigation({ empty }: { empty: boolean }) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const { zoom } = useViewport();
  return (
    <Panel
      position="bottom-left"
      className="flex items-center gap-1 rounded-lg border border-strong-border bg-popover p-1 text-popover-foreground shadow-floating"
    >
      <IconButton
        label="Zoom out"
        disabled={zoom <= 0.1}
        onClick={() => {
          zoomOut().catch(console.error);
        }}
      >
        <Minus />
      </IconButton>
      <span className="w-11 text-center text-xs tabular-nums">
        {Math.round(zoom * 100)}%
      </span>
      <IconButton
        label="Zoom in"
        disabled={zoom >= 2}
        onClick={() => {
          zoomIn().catch(console.error);
        }}
      >
        <Plus />
      </IconButton>
      <span className="h-4 border-l border-strong-border" />
      <IconButton
        label="Fit graph"
        disabled={empty}
        onClick={() => {
          fitView({ padding: { x: 24, y: 60 }, maxZoom: 1.25 }).catch(
            console.error,
          );
        }}
      >
        <Scan />
      </IconButton>
    </Panel>
  );
}
function EmptyCanvas({ onStart }: { onStart: () => void }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-1 grid place-content-center justify-items-center px-6 text-center">
      <div className="mb-6 flex items-end" aria-hidden="true">
        <span className="rounded-xl border border-strong-border bg-card p-1.5 shadow-floating">
          <NodeIcon type="Input" />
        </span>
        <svg width="48" height="46" className="stroke-edge" fill="none">
          <path d="M0 23C24 23 24 1 48 1" strokeWidth="1.5" />
          <circle cx="2" cy="23" r="2" className="fill-edge" />
        </svg>
        <span className="mb-5 rounded-xl border border-strong-border bg-card p-2 shadow-floating">
          <NodeIcon type="Codex" />
        </span>
        <svg width="48" height="46" className="stroke-edge" fill="none">
          <path d="M0 1C24 1 24 23 48 23" strokeWidth="1.5" />
          <circle cx="46" cy="23" r="2" className="fill-edge" />
        </svg>
        <span className="rounded-xl border border-strong-border bg-card p-1.5 shadow-floating">
          <NodeIcon type="Output" />
        </span>
      </div>
      <h2 className="text-xl font-semibold tracking-tight">
        Build your blueprint
      </h2>
      <p className="mt-1.5 text-muted-foreground">
        Start with an input, then connect it to a Codex node.
      </p>
      <Button className="pointer-events-auto mt-5" onClick={onStart}>
        <Plus /> Add input node
      </Button>
    </div>
  );
}

export function Canvas({
  onDelete,
  onStart,
}: {
  onDelete: (id: string) => void;
  onStart: () => void;
}) {
  const selected = useSelectedId();
  const dirty = useDirty();
  const saved = useSavedVersion();
  const runNodes = useMatchingNodes(dirty ? null : saved);
  const runStatuses = useMemo(
    () => new Map(runNodes?.map(({ id, status }) => [id, status])),
    [runNodes],
  );
  const graph = useFlowGraph();
  const error = useEditorError();
  const empty = !graph.nodes.length;
  const [fitOnOpen] = useState(!empty);
  return (
    <CanvasRunStatuses.Provider value={runStatuses}>
      <ReactFlow
        {...graph}
        fitView={fitOnOpen}
        fitViewOptions={{ maxZoom: 1.25, padding: 0.15 }}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onKeyDown={(event) => {
          if (event.key !== "Delete" && event.key !== "Backspace") return;
          if (
            !selected ||
            !(event.target instanceof Element) ||
            event.target.getAttribute("data-id") !== flowId(selected)
          )
            return;
          event.preventDefault();
          onDelete(selected);
        }}
        deleteKeyCode={null}
        onNodeClick={focusElement}
        onEdgeClick={focusElement}
        multiSelectionKeyCode={null}
        selectionKeyCode={null}
        minZoom={0.1}
        onConnect={onConnect}
        onConnectStart={() => showConnectionError(null)}
        onConnectEnd={(...[, state]) => {
          if (state.isValid === false)
            showConnectionError(
              "Connect an outgoing port to an incoming port.",
            );
        }}
        onPaneClick={() => showConnectionError(null)}
      >
        <Background gap={22} size={1.6} />
        {empty && <EmptyCanvas onStart={onStart} />}
        {error && (
          <Panel
            position="top-center"
            role="alert"
            className="flex w-max max-w-[90%] items-center gap-2 rounded-lg border bg-popover py-1 pr-1 pl-3 text-xs text-warning shadow-floating"
          >
            <CircleAlert className="size-4" />
            {error}
            <IconButton
              label="Dismiss error"
              onClick={() => showConnectionError(null)}
            >
              <X />
            </IconButton>
          </Panel>
        )}
        <Navigation empty={empty} />
      </ReactFlow>
    </CanvasRunStatuses.Provider>
  );
}
