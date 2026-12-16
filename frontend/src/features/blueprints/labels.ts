import type { BlueprintNode } from "@tetrastar/blueprints";

export function nodeLabels(
  nodes: Readonly<Record<string, Readonly<BlueprintNode>>>,
) {
  const labels = new Map<string, string>();
  const groups = new Map<string, string[]>();
  for (const node of Object.values(nodes)) {
    const name = node.name.trim() || "Unnamed " + node.type;
    const ids = groups.get(name) ?? [];
    ids.push(node.id);
    groups.set(name, ids);
  }
  for (const [name, ids] of groups) {
    let ordinal = 1;
    for (const id of ids) {
      let label = name;
      if (ids.length > 1) {
        do label = `${name} (${ordinal++})`;
        while (groups.has(label));
      }
      labels.set(id, label);
    }
  }
  return labels;
}
