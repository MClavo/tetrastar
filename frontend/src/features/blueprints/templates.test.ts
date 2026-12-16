import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { it, expect, vi } from "vitest";
import {
  availableReferences,
  parseTemplate,
  validateTemplate,
  resolveTemplate,
  variableError,
} from "./domain/templates";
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
import type { Graph } from "./domain/blueprint";

const task = {
  name: "task",
  description: "What to do",
  required: true,
  defaultValue: "",
};
it.each(["", "9x", "two words", "a.b", "task-1", "é", "a\n"])(
  "rejects the identifier %j",
  (name) => {
    expect(variableError([], name)).toBeTruthy();
  },
);
it("checks duplicates per input and permits edits to the same declaration", () => {
  expect(variableError([task], "task")).toContain("already");
  expect(variableError([task], "task", "task")).toBeNull();
  expect(variableError([task], "Task")).toBeNull();
  expect(variableError([], "_task2")).toBeNull();
});

it("parses adjacent tokens and preserves ordinary braces", () => {
  expect(parseTemplate("{a}{{input_1.task}}{{codex_1.output}}!")).toEqual([
    { kind: "text", text: "{a}" },
    { kind: "reference", text: "{{input_1.task}}", key: "input_1.task" },
    { kind: "reference", text: "{{codex_1.output}}", key: "codex_1.output" },
    { kind: "text", text: "!" },
  ]);
});
it.each([
  "{{x}}",
  "{{a.b.c}}",
  "{{ a.b }}",
  "{{a.1}}",
  "{{a.b",
  "{{",
  "{{}}",
  "{{a.b()}}",
])("keeps malformed input %j literal", (text) => {
  expect(validateTemplate(text, [])).toEqual(["Malformed reference: " + text]);
  expect(resolveTemplate(text, new Map([["a.b", "value"]]))).toBe(text);
});
it.each(["}}", '{"data":{"a":1}}', "if (x) { if (y) { run(); }}"])(
  "treats unmatched closing braces in %j as text",
  (text) => {
    expect(parseTemplate(text)).toEqual([{ kind: "text", text }]);
    expect(validateTemplate(text, [])).toEqual([]);
    expect(resolveTemplate(text, new Map())).toBe(text);
  },
);
it.each(["{{", "{{unfinished\nTask: "])(
  "recovers at the next opening delimiter after %j",
  (prefix) => {
    const text = prefix + "{{input_1.task}}{{missing.key}}}}";
    const groups = [{ id: "start", references: ["input_1.task"] }];
    expect(validateTemplate(text, groups)).toEqual([
      "Malformed reference: " + prefix,
      "Unresolved reference: {{missing.key}}",
    ]);
    expect(resolveTemplate(text, new Map([["input_1.task", "review"]]))).toBe(
      prefix + "review{{missing.key}}}}",
    );
  },
);
it("substitutes all occurrences literally, including empty strings, without rescanning values", () => {
  const values = new Map([
    ["a.b", "$&{{a.c}}"],
    ["a.c", ""],
  ]);
  expect(resolveTemplate("{{a.b}}/{{a.b}}/{{a.c}}/{{a.d}}", values)).toBe(
    "$&{{a.c}}/$&{{a.c}}//{{a.d}}",
  );
  expect(resolveTemplate("", values)).toBe("");
});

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
  renameNode(a, "Another name");
  expect(graph().nodes[a]?.referenceKey).toBe("codex_1");
  expect(graph().nodes[b]?.referenceKey).toBe("codex_2");
  deleteElement(b);
  const c = addNode("Codex", point);
  expect(graph().nodes[c]?.referenceKey).toBe("codex_3");
});
it("exposes only transitive predecessors and preserves draft text across invalidation", () => {
  const input = addNode("Input", point),
    first = addNode("Codex", point),
    second = addNode("Codex", point),
    end = addNode("Output", point),
    other = addNode("Input", point);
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
