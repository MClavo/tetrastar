export type Variable = Readonly<{
  name: string;
  description: string;
  required: boolean;
  defaultValue?: string;
}>;

type BaseNode = { id: string; name: string; readonly referenceKey: string };
export type BlueprintNode = BaseNode &
  (
    | { type: "Input"; variables: readonly Variable[] }
    | { type: "Codex"; prompt: string }
    | { type: "Output"; template: string }
  );
export type NodeType = BlueprintNode["type"];
export type Link = { id: string; source: string; target: string };
export type Blueprint = {
  name: string;
  nodes: Record<string, BlueprintNode>;
  links: Link[];
};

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
    referenceKey: type.toLowerCase() + "_" + ordinal,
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

export function validateTarget({ nodes, links }: Graph, source: string) {
  const outgoing = links.find((link) => link.source === source);
  const previous = new Map(links.map((link) => [link.target, link.source]));
  // Only the start of the source's chain can accept a link that closes a cycle.
  let start = source;
  for (
    let parent = previous.get(start);
    parent !== undefined;
    parent = previous.get(start)
  )
    start = parent;

  return (target: string): string | null => {
    if (!Object.hasOwn(nodes, source) || !Object.hasOwn(nodes, target))
      return "Both nodes must exist.";
    if (source === target) return "A node cannot connect to itself.";
    if (nodes[source]?.type === "Output")
      return "Output nodes cannot send connections.";
    if (nodes[target]?.type === "Input")
      return "Input nodes cannot receive connections.";
    if (outgoing?.target === target)
      return "These nodes are already connected.";
    if (outgoing) return "The source already has an outgoing connection.";
    if (previous.has(target))
      return "The destination already has an incoming connection.";
    if (target === start) return "This connection would create a cycle.";
    return null;
  };
}
