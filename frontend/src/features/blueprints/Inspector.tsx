import { useRef } from "react";
import {
  ArrowDown,
  ChevronDown,
  MousePointerSquareDashed,
  SlidersHorizontal,
  Trash2,
  Cable,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/shared/components/ui/dropdown-menu";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { TemplateEditor } from "./TemplateEditor";
import { Variables } from "./Variables";
import { availableReferences } from "./domain/templates";
import { IconButton } from "@/shared/components/ui/icon-button";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { validateTarget } from "./domain/blueprint";
import { nodeLabels } from "./labels";
import {
  useSelectedId,
  useSelectedNode,
  useLinks,
  useNodes,
  renameNode,
  setPrompt,
  setOutputTemplate,
  connect,
} from "./state";
import { NodeIcon } from "./Nodes";

export function Inspector({ onDelete }: { onDelete: (id: string) => void }) {
  const nameInput = useRef<HTMLInputElement>(null);
  const id = useSelectedId();
  const node = useSelectedNode();
  const links = useLinks();
  const link = links.find((item) => item.id === id);
  const nodes = useNodes();
  const labels = nodeLabels(nodes);
  const check = node && validateTarget({ nodes, links }, node.id);
  const targets = check
    ? Object.values(nodes).filter((target) => !check(target.id))
    : [];
  const next = links.find((item) => item.source === id)?.target;

  function endpoint(nodeId: string) {
    const endpointNode = nodes[nodeId];
    return (
      endpointNode && (
        <div className="flex min-w-0 items-center gap-2.5 text-sm">
          <NodeIcon type={endpointNode.type} />
          <span className="truncate" title={labels.get(nodeId)}>
            {labels.get(nodeId)}
          </span>
        </div>
      )
    );
  }

  return (
    <aside
      aria-label="Inspector"
      className="w-62 shrink-0 overflow-y-auto border-l bg-panel lg:w-68 xl:w-72 2xl:w-80"
    >
      <div className="flex h-13 items-center gap-2 px-4">
        <SlidersHorizontal className="size-4 text-muted-foreground" />
        <h2 className="font-semibold">Inspector</h2>
      </div>
      <Separator />
      {node || link ? (
        <div className="p-4" key={id}>
          <div className="mb-5 flex items-center gap-2.5">
            {node ? (
              <NodeIcon type={node.type} />
            ) : (
              <Cable className="size-4 text-muted-foreground" />
            )}
            <h3 className="text-base font-semibold">
              {node ? `${node.type} node` : "Connection"}
              {node && (
                <code className="block text-xs font-normal text-muted-foreground">
                  {node.referenceKey}
                </code>
              )}
            </h3>
            <IconButton
              className="ml-auto text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              label={node ? "Delete node" : "Delete connection"}
              onClick={() => id && onDelete(id)}
            >
              <Trash2 />
            </IconButton>
          </div>
          {node && (
            <div className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="node-name">Name</Label>
                <Input
                  ref={nameInput}
                  id="node-name"
                  value={node.name}
                  onChange={(event) => renameNode(node.id, event.target.value)}
                />
              </div>
              {node.type === "Input" ? (
                <Variables id={node.id} variables={node.variables} />
              ) : (
                <TemplateEditor
                  label={node.type === "Codex" ? "Prompt" : "Output template"}
                  value={node.type === "Codex" ? node.prompt : node.template}
                  onChange={(text) =>
                    node.type === "Codex"
                      ? setPrompt(node.id, text)
                      : setOutputTemplate(node.id, text)
                  }
                  groups={availableReferences({ nodes, links }, node.id)}
                  labels={labels}
                />
              )}
              {(next || targets.length > 0) && (
                <div className="space-y-3 border-t pt-4">
                  <h4 className="text-xs font-medium text-muted-foreground">
                    Next node
                  </h4>
                  {next ? (
                    endpoint(next)
                  ) : (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            className="w-full justify-between"
                            variant="outline"
                          />
                        }
                      >
                        Connect to <ChevronDown />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        {targets.map((target) => (
                          <DropdownMenuItem
                            key={target.id}
                            onClick={() => {
                              if (!connect(node.id, target.id))
                                requestAnimationFrame(() =>
                                  nameInput.current?.focus(),
                                );
                            }}
                          >
                            {endpoint(target.id)}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              )}
            </div>
          )}
          {link && (
            <div className="space-y-2">
              {endpoint(link.source)}
              <ArrowDown className="ml-2 size-4 text-muted-foreground" />
              {endpoint(link.target)}
            </div>
          )}
        </div>
      ) : (
        <div className="mx-auto max-w-56 px-4 py-12 text-center text-muted-foreground">
          <MousePointerSquareDashed
            className="mx-auto mb-3 size-6"
            strokeWidth={1.5}
          />
          <p className="mb-1 font-medium text-foreground">Nothing selected</p>
          <p className="text-xs leading-5">
            Select a node or connection to view its properties.
          </p>
        </div>
      )}
    </aside>
  );
}
