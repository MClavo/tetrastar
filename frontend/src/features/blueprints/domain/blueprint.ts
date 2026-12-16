type BaseNode = { id: string; name: string };
export type BlueprintNode = BaseNode &
  ({ type: "Input" } | { type: "Codex"; prompt: string } | { type: "Output" });
export type NodeType = BlueprintNode["type"];
export type Link = { id: string; source: string; target: string };
export type Blueprint = {
  name: string;
  nodes: Record<string, BlueprintNode>;
  links: Link[];
};

export function createNode(id: string, type: NodeType): BlueprintNode {
  return type === "Codex"
    ? { id, type, name: type, prompt: "" }
    : { id, type, name: type };
}

type Graph = {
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
