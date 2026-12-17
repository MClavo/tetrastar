import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { assert, it, expect, vi } from "vitest";
import {
  type Graph,
  availableReferences,
  validateTemplate,
} from "@tetrastar/blueprints";
import {
  addNode,
  connect,
  renameNode,
  deleteElement,
  saveVariable,
  removeVariable,
  setPrompt,
  setOutputTemplate,
  useNodes,
  useLinks,
} from "./state";

const task = {
  name: "task",
  description: "What to do",
  required: true,
  defaultValue: "",
};
// Server rendering normally reads Zustand's initial snapshot. Exercise the
// client snapshot through the public hooks without exposing the private store.
vi.spyOn(React, "useSyncExternalStore").mockImplementation(
  (...[, getSnapshot]) => getSnapshot(),
);

function graph() {
  let result: Graph = { nodes: {}, links: [] };
  function Probe() {
    result = { nodes: useNodes(), links: useLinks() };
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  return result;
}
const point = { x: 0, y: 0 };
it("keeps keys stable and retires the highest issued number even after deletion", () => {
  const a = addNode("Codex", point),
    b = addNode("Codex", point);
  assert(a && b);
  renameNode(a, "Another name");
  expect(graph().nodes[a]?.referenceKey).toBe("codex_1");
  expect(graph().nodes[b]?.referenceKey).toBe("codex_2");
  deleteElement(b);
  const c = addNode("Codex", point);
  assert(c);
  expect(graph().nodes[c]?.referenceKey).toBe("codex_3");
});
it("exposes only transitive predecessors and preserves draft text across invalidation", () => {
  const input = addNode("Input", point),
    first = addNode("Codex", point),
    second = addNode("Codex", point),
    end = addNode("Output", point),
    other = addNode("Input", point);
  assert(input && first && second && end && other);
  saveVariable(input, task);
  saveVariable(input, { ...task, description: "duplicate" });
  saveVariable(input, { ...task, name: "1bad" });
  saveVariable(other, task);
  expect(graph().nodes[input]).toMatchObject({ variables: [task] });
  expect(graph().nodes[other]).toMatchObject({ variables: [task] });
  connect(input, first);
  connect(first, second);
  connect(second, end);
  const key = (id: string) => graph().nodes[id]?.referenceKey;
  const prompt = "{{input_1.task}}";
  const template = prompt + "{{" + key(first) + ".output}}";
  setPrompt(first, prompt);
  setOutputTemplate(end, template);
  const groups = () => availableReferences(graph(), end);
  expect(groups().map((g) => g.id)).toEqual([input, first, second]);
  expect(validateTemplate(template, groups())).toEqual([]);
  for (const ref of [
    key(first) + ".output",
    key(second) + ".output",
    "input_2.task",
    "input_1.missing",
    "missing.x",
  ]) {
    expect(
      validateTemplate("{{" + ref + "}}", availableReferences(graph(), first)),
    ).toEqual(["Unresolved reference: {{" + ref + "}}"]);
  }
  saveVariable(input, { ...task, name: "request" }, "task");
  expect(validateTemplate(template, groups())).toEqual([
    "Unresolved reference: " + prompt,
  ]);
  removeVariable(input, "request");
  expect(graph().nodes[input]).toMatchObject({ variables: [] });
  saveVariable(input, task);
  const edge = graph().links.find((link) => link.source === first);
  if (!edge) throw Error("Missing connection");
  deleteElement(edge.id);
  expect(validateTemplate(template, groups())).toHaveLength(2);
  connect(first, second);
  expect(validateTemplate(template, groups())).toEqual([]);
  deleteElement(input);
  expect(graph().nodes[first]).toMatchObject({ prompt });
  deleteElement(first);
  expect(graph().nodes[end]).toMatchObject({ template });
  expect(validateTemplate(template, groups())).toHaveLength(2);
});
