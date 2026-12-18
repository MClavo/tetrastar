import { useMemo, useRef, useState, type ReactNode } from "react";
import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import {
  GripVertical,
  PanelLeft,
  PanelRight,
  Pencil,
  Slash,
} from "lucide-react";
import { Input } from "@/shared/components/ui/input";
import { IconButton } from "@/shared/components/ui/icon-button";
import { Button } from "@/shared/components/ui/button";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import {
  useBlueprintName,
  useDirty,
  useNodes,
  usePending,
  useSavedVersion,
  readRunnableBlueprint,
  saveDocument,
  useGeneration,
  renameBlueprint,
  addNode,
  deleteElement,
} from "./state";
import { RunControls } from "@/features/execution";
import { useSelectedWorkspace } from "@/features/workspaces";
import { nodeLabels } from "./labels";
import { DocumentControls } from "./DocumentControls";
import { Inspector } from "./Inspector";
import { NodeIdentity, headerHeight, nodeWidth } from "./Nodes";
import { Canvas } from "./Canvas";
import type { NodeType } from "@tetrastar/blueprints";

function BlueprintName() {
  const name = useBlueprintName();
  return (
    <label className="group relative min-w-0">
      <Input
        className="field-sizing-content max-w-full min-w-0 truncate border-transparent bg-transparent pr-7 font-medium hover:border-transparent hover:bg-accent focus:bg-field"
        aria-label="Blueprint name"
        placeholder="Untitled blueprint"
        value={name}
        onChange={(event) => renameBlueprint(event.target.value)}
      />
      <Pencil
        aria-hidden="true"
        className="pointer-events-none absolute top-2.5 right-2 size-3 text-muted-foreground group-focus-within:hidden"
      />
    </label>
  );
}

const mime = "application/x-tetrastar-node";
function Workspace({
  health,
  showLibrary,
  showInspector,
}: {
  health: ReactNode;
  showLibrary: boolean;
  showInspector: boolean;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const flow = useReactFlow();
  function remove(id: string) {
    deleteElement(id);
    canvas.current?.focus();
  }
  function insert(type: NodeType) {
    const bounds = canvas.current?.getBoundingClientRect();
    if (!bounds) return;
    const center = flow.screenToFlowPosition({
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2,
    });
    const existing = flow.getNodes();
    // Reserve room for a two-line Codex preview even before a prompt is entered.
    const maxHeight = 120;
    const step = nodeWidth + 48;
    const columns = Math.max(
      1,
      Math.floor(bounds.width / flow.getZoom() / step),
    );
    let i = 0;
    let position: { x: number; y: number };
    do {
      position = {
        x:
          center.x + ((i % columns) - (columns - 1) / 2) * step - nodeWidth / 2,
        y:
          center.y -
          headerHeight / 2 +
          Math.floor(i / columns) * (maxHeight + 32),
      };
      i++;
    } while (
      existing.some(
        (node) =>
          Math.abs(node.position.x - position.x) < nodeWidth + 16 &&
          Math.abs(node.position.y - position.y) < maxHeight + 16,
      )
    );
    if (!addNode(type, position)) return;
    if (
      (position.y - center.y + maxHeight) * flow.getZoom() >
      bounds.height / 2
    )
      flow
        .setCenter(position.x + nodeWidth / 2, position.y + headerHeight / 2, {
          zoom: flow.getZoom(),
        })
        .catch(console.error);
  }
  return (
    <div className="flex min-h-0 flex-1">
      {showLibrary && (
        <aside
          aria-label="Node library"
          className="flex w-48 shrink-0 flex-col overflow-y-auto border-r bg-panel xl:w-53 2xl:w-56"
        >
          <h2 className="flex h-13 shrink-0 items-center px-4 font-semibold">
            Node library
          </h2>
          <div className="space-y-0.5 px-2">
            {(["Input", "Codex", "Output"] as const).map((type) => (
              <Button
                variant="ghost"
                aria-label={`Add ${type}`}
                className="group h-13 w-full cursor-grab justify-start gap-2.5 px-2 active:cursor-grabbing"
                key={type}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData(mime, type);
                  event.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => insert(type)}
              >
                <NodeIdentity type={type} />
                <GripVertical className="ml-auto size-3.5 text-muted-foreground opacity-60 group-hover:opacity-100" />
              </Button>
            ))}
          </div>
          <p className="px-4 py-3 text-xs leading-5 text-muted-foreground">
            Click or drag to add a node.
          </p>
          <div className="mt-auto border-t px-4 py-3">{health}</div>
        </aside>
      )}
      <div
        ref={canvas}
        role="region"
        aria-label="Blueprint canvas"
        tabIndex={-1}
        className="min-w-0 flex-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes(mime)) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          const type = event.dataTransfer.getData(mime);
          if (type !== "Input" && type !== "Codex" && type !== "Output") return;
          const point = flow.screenToFlowPosition({
            x: event.clientX,
            y: event.clientY,
          });
          addNode(type, {
            x: point.x - nodeWidth / 2,
            y: point.y - headerHeight / 2,
          });
        }}
      >
        <Canvas
          onDelete={remove}
          onStart={() => {
            insert("Input");
            canvas.current?.focus();
          }}
        />
      </div>
      {showInspector && <Inspector onDelete={remove} />}
    </div>
  );
}

function BlueprintRunControls() {
  const name = useBlueprintName();
  const workspace = useSelectedWorkspace();
  const saved = useSavedVersion();
  const dirty = useDirty();
  const pending = usePending();
  const nodes = useNodes();
  const names = useMemo(() => nodeLabels(nodes), [nodes]);
  const input = Object.values(nodes).find(({ type }) => type === "Input");
  return (
    <RunControls
      saved={saved}
      dirty={dirty}
      documentPending={!!pending}
      blueprintName={name}
      workspace={workspace}
      variables={input?.type === "Input" ? input.variables : []}
      nodeNames={names}
      readRunnableBlueprint={readRunnableBlueprint}
      saveDocument={saveDocument}
    />
  );
}

export function BlueprintEditor({
  headerControls,
  brand,
  health,
}: {
  brand: ReactNode;
  headerControls: ReactNode;
  health: ReactNode;
}) {
  const generation = useGeneration();
  const [showLibrary, setShowLibrary] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  return (
    <TooltipProvider delay={350}>
      <header className="flex h-13 shrink-0 items-center gap-1 border-b bg-panel px-4">
        <h1 className="mr-2 flex">{brand}</h1>
        <Slash
          aria-hidden="true"
          className="mx-1 size-4 shrink-0 text-strong-border"
        />
        <BlueprintName />
        <div className="ml-auto flex shrink-0 items-center gap-1 text-muted-foreground">
          {headerControls}
          <DocumentControls />
          <BlueprintRunControls />
          <span className="mx-2 h-4 border-l" />
          <IconButton
            size="icon"
            className="aria-pressed:bg-secondary aria-pressed:text-foreground"
            label="Node library"
            aria-pressed={showLibrary}
            onClick={() => setShowLibrary(!showLibrary)}
          >
            <PanelLeft />
          </IconButton>
          <IconButton
            size="icon"
            className="aria-pressed:bg-secondary aria-pressed:text-foreground"
            label="Inspector"
            aria-pressed={showInspector}
            onClick={() => setShowInspector(!showInspector)}
          >
            <PanelRight />
          </IconButton>
        </div>
      </header>
      <ReactFlowProvider key={generation}>
        <Workspace
          health={health}
          showLibrary={showLibrary}
          showInspector={showInspector}
        />
      </ReactFlowProvider>
    </TooltipProvider>
  );
}
