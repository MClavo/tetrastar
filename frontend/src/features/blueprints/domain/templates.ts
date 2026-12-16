import type { Graph, Variable } from "./blueprint";

const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function variableError(
  variables: readonly Variable[],
  name: string,
  original?: string,
) {
  if (!identifier.test(name))
    return "Start with a letter or underscore. Use only A–Z, a–z, digits and underscores.";
  if (name !== original && variables.some((v) => v.name === name))
    return "This input already has a variable with that name.";
  return null;
}

export type ReferenceGroup = { id: string; references: string[] };

export function availableReferences({ nodes, links }: Graph, id: string) {
  const previous = new Map(links.map((link) => [link.target, link.source]));
  const groups: ReferenceGroup[] = [];
  // Valid drafts are acyclic and have at most one incoming link per node.
  for (
    let parent = previous.get(id);
    parent !== undefined;
    parent = previous.get(parent)
  ) {
    const node = nodes[parent];
    if (!node) break;
    const names =
      node.type === "Input"
        ? node.variables.map((v) => v.name)
        : node.type === "Codex"
          ? ["output"]
          : [];
    if (names.length)
      groups.push({
        id: parent,
        references: names.map((name) => node.referenceKey + "." + name),
      });
  }
  return groups.reverse();
}

type Part =
  | { kind: "text" | "malformed"; text: string }
  | { kind: "reference"; text: string; key: string };

export function parseTemplate(template: string): Part[] {
  const parts: Part[] = [];
  let cursor = 0;
  // Leave the next opening delimiter for a new match if this one never closes.
  for (const match of template.matchAll(/\{\{[\s\S]*?(?:\}\}|(?=\{\{)|$)/g)) {
    if (match.index > cursor)
      parts.push({ kind: "text", text: template.slice(cursor, match.index) });
    const text = match[0];
    const key = text.slice(2, -2);
    const fields = key.split(".");
    if (
      text.endsWith("}}") &&
      fields.length === 2 &&
      fields.every((field) => identifier.test(field))
    )
      parts.push({ kind: "reference", text, key });
    else parts.push({ kind: "malformed", text });
    cursor = match.index + text.length;
  }
  if (cursor < template.length)
    parts.push({ kind: "text", text: template.slice(cursor) });
  return parts;
}

export function validateTemplate(
  template: string,
  groups: readonly ReferenceGroup[],
) {
  const available = new Set(groups.flatMap((group) => group.references));
  const errors = new Set<string>();
  for (const part of parseTemplate(template)) {
    if (part.kind === "malformed")
      errors.add("Malformed reference: " + part.text);
    if (part.kind === "reference" && !available.has(part.key))
      errors.add("Unresolved reference: " + part.text);
  }
  return [...errors];
}

// Substitute supplied values once. Keep missing and malformed tokens intact.
export function resolveTemplate(
  template: string,
  values: ReadonlyMap<string, string>,
) {
  return parseTemplate(template)
    .map((part) =>
      part.kind === "reference"
        ? (values.get(part.key) ?? part.text)
        : part.text,
    )
    .join("");
}
