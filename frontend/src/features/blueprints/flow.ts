import { useMemo } from "react";
import {
  MarkerType,
  type Edge,
  type Node,
  type OnNodesChange,
  type OnEdgesChange,
} from "@xyflow/react";
import { nodeLabels } from "./labels";
import type { BlueprintNode, Link } from "@tetrastar/blueprints";
import {
  deleteElement,
  connect,
  selectElement,
  updateLayout,
  useLayout,
  useNodes,
  useLinks,
  useSelectedId,
} from "./state";

// React Flow interpolates IDs into selectors. Encode unsafe UTF-16 code units
// and the escape marker itself so distinct document IDs stay distinct.
export function flowId(id: string) {
  return id.replace(
    /[^A-Za-z0-9_-]/g,
    (char) => "%" + char.charCodeAt(0).toString(16).padStart(4, "0"),
  );
}

function documentId(id: string) {
  return id.replace(/%[0-9a-f]{4}/g, (escape) =>
    String.fromCharCode(Number.parseInt(escape.slice(1), 16)),
  );
}

export type FlowNode = Node<
  { node: Readonly<BlueprintNode>; label: string },
  "blueprint"
>;
type Placement = ReturnType<typeof useLayout>[string];
// Immer keeps untouched placements stable, so dragging replaces only the moved node.
const projected = new WeakMap<Placement, FlowNode>();
function project(
  data: Readonly<BlueprintNode>,
  placement: Placement,
  selected: boolean,
  label: string,
): FlowNode {
  const cached = projected.get(placement);
  if (
    cached?.data.node === data &&
    cached.selected === selected &&
    cached.data.label === label
  )
    return cached;
  const node: FlowNode = {
    id: flowId(data.id),
    type: "blueprint",
    ariaLabel: label,
    data: { node: data, label },
    ...placement,
    selected,
  };
  projected.set(placement, node);
  return node;
}

const projectedEdges = new WeakMap<Readonly<Link>, Edge>();

export function projectEdge(
  link: Readonly<Link>,
  labels: ReadonlyMap<string, string>,
  selected: boolean,
): Edge {
  const ariaLabel = `${labels.get(link.source)} to ${labels.get(link.target)}`;
  const cached = projectedEdges.get(link);
  if (cached?.selected === selected && cached.ariaLabel === ariaLabel)
    return cached;
  const edge = {
    id: flowId(link.id),
    source: flowId(link.source),
    target: flowId(link.target),
    selected,
    ariaLabel,
    markerEnd: { type: MarkerType.ArrowClosed },
  };
  projectedEdges.set(link, edge);
  return edge;
}

export function useFlowGraph() {
  const nodes = useNodes(),
    layout = useLayout(),
    links = useLinks(),
    selected = useSelectedId();
  const labels = useMemo(() => nodeLabels(nodes), [nodes]);
  const flowNodes = useMemo(
    () =>
      Object.values(nodes).flatMap((node) => {
        const placement = layout[node.id];
        return placement
          ? [
              project(
                node,
                placement,
                node.id === selected,
                labels.get(node.id) ?? node.type,
              ),
            ]
          : [];
      }),
    [nodes, layout, selected, labels],
  );
  const edges = useMemo(
    () => links.map((link) => projectEdge(link, labels, link.id === selected)),
    [links, selected, labels],
  );
  return { nodes: flowNodes, edges };
}
export const onNodesChange: OnNodesChange<FlowNode> = (changes) => {
  for (const change of changes) {
    if (change.type === "position" || change.type === "dimensions")
      updateLayout(documentId(change.id), change);
    if (change.type === "select")
      selectElement(documentId(change.id), change.selected);
    if (change.type === "remove") deleteElement(documentId(change.id));
  }
};
export const onEdgesChange: OnEdgesChange = (changes) => {
  for (const change of changes) {
    if (change.type === "select")
      selectElement(documentId(change.id), change.selected);
    if (change.type === "remove") deleteElement(documentId(change.id));
  }
};

export function onConnect({
  source,
  target,
}: {
  source: string;
  target: string;
}) {
  connect(documentId(source), documentId(target));
}
