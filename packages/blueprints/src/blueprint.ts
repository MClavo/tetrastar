import type { BlueprintNode, Link, NodeType } from "./model.ts";

export function referenceKey(type: NodeType, ordinal: number) {
  if (!Number.isSafeInteger(ordinal) || ordinal < 1)
    throw new RangeError("Invalid reference ordinal");
  return type.toLowerCase() + "_" + ordinal;
}

export function createNode<T extends NodeType>(
  id: string,
  type: T,
  ordinal: number,
): Extract<BlueprintNode, { type: T }>;
export function createNode(
  id: string,
  type: NodeType,
  ordinal: number,
): BlueprintNode {
  const base = {
    id,
    name: type,
    referenceKey: referenceKey(type, ordinal),
  };
  switch (type) {
    case "Input":
      return { ...base, type, variables: [] };
    case "Codex":
      return { ...base, type, prompt: "" };
    case "Output":
      return { ...base, type, template: "" };
  }
}

export type Graph = {
  nodes: Readonly<Record<string, Readonly<BlueprintNode>>>;
  links: readonly Readonly<Link>[];
};

export function connectionError(graph: Graph, source: string, target: string) {
  return validateTarget(graph, source)(target);
}

function portError(
  nodes: Graph["nodes"],
  source: string,
  target: string,
  outgoing: string | undefined,
  incoming: boolean,
) {
  if (!Object.hasOwn(nodes, source) || !Object.hasOwn(nodes, target))
    return "Both nodes must exist.";
  if (source === target) return "A node cannot connect to itself.";
  if (nodes[source]?.type === "Output")
    return "Output nodes cannot send connections.";
  if (nodes[target]?.type === "Input")
    return "Input nodes cannot receive connections.";
  if (outgoing === target) return "These nodes are already connected.";
  if (outgoing) return "The source already has an outgoing connection.";
  if (incoming) return "The destination already has an incoming connection.";

  return null;
}

// A sequential chain has one predecessor per node. Stop before revisiting
// any node, including the starting node, even on unvalidated input.
export function predecessors(
  previous: ReadonlyMap<string, string>,
  id: string,
) {
  const ancestors = new Set<string>();
  for (
    let parent = previous.get(id);
    parent !== undefined;
    parent = previous.get(parent)
  ) {
    if (parent === id || ancestors.has(parent))
      return { ancestors, cyclic: true };
    ancestors.add(parent);
  }
  return { ancestors, cyclic: false };
}

export function validateTarget({ nodes, links }: Graph, source: string) {
  const outgoing = links.find((link) => link.source === source)?.target;
  const previous = new Map(links.map((link) => [link.target, link.source]));
  const { ancestors, cyclic } = predecessors(previous, source);
  if (cyclic) return () => cycleError;
  return (target: string) =>
    portError(nodes, source, target, outgoing, previous.has(target)) ??
    (ancestors.has(target) ? cycleError : null);
}

const cycleError = "This connection would create a cycle.";

export function graphError({ nodes, links }: Graph) {
  const next = new Map<string, string>();
  const previous = new Map<string, string>();
  const ids = new Set<string>();
  for (const { id, source, target } of links) {
    if (ids.has(id) || Object.hasOwn(nodes, id)) return "Duplicate element ID.";
    ids.add(id);
    const error = portError(
      nodes,
      source,
      target,
      next.get(source),
      previous.has(target),
    );
    if (error) return error;
    next.set(source, target);
    previous.set(target, source);
  }
  // Remove checked prefixes so validation stays linear regardless of link order.
  for (const id of previous.keys()) {
    const { ancestors, cyclic } = predecessors(previous, id);
    if (cyclic) return cycleError;
    previous.delete(id);
    for (const parent of ancestors) previous.delete(parent);
  }
  return null;
}
