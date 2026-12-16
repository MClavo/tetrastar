import { it, expect } from "vitest";
import {
  createNode,
  parseDocument,
  serializeDocument,
  connectionError,
  availableReferences,
  type BlueprintDocument,
} from "../src/index.ts";

const variable = {
  name: "task",
  description: "What to do",
  required: true,
  defaultValue: "",
};
const nodes = {
  start: {
    ...createNode("start", "Input", 2),
    variables: [variable, { name: "other", description: "", required: false }],
  },
  a: {
    ...createNode("a", "Codex", 3),
    name: "Review",
    prompt: "  {{broken\n{{input_2.task}} {{missing.name}} ",
  },
  b: createNode("b", "Codex", 5),
  end: {
    ...createNode("end", "Output", 1),
    template: "{{bad}}\r\n{{codex_4.output}}",
  },
};
const links = [
  { id: "1", source: "start", target: "a" },
  { id: "2", source: "a", target: "b" },
  { id: "3", source: "b", target: "end" },
];
const positions = {
  start: { x: -2.5, y: 1 },
  a: { x: 10, y: 2 },
  b: { x: 30, y: 0 },
  end: { x: 80, y: 3 },
};
const issued = { Input: 2, Codex: 8, Output: 1 };
const definition = { nodes, links, positions, issued };
const doc = {
  id: "draft",
  name: "Draft",
  schemaVersion: 1,
  revision: 7,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
  definition,
} satisfies BlueprintDocument;

it("round trips all data, including retired ordinals, blank defaults and unfinished text", () => {
  const parsed = parseDocument(JSON.parse(serializeDocument(doc)));
  expect(parsed).toStrictEqual(doc);
  expect(parsed.definition.nodes.a).not.toBe(nodes.a);
});
it("accepts disconnected drafts and empty graphs", () => {
  for (const draft of [
    { ...definition, links: [] },
    { nodes: {}, positions: {}, links: [], issued },
  ])
    expect(
      parseDocument({ ...doc, definition: draft }).definition,
    ).toStrictEqual(draft);
});
it("rejects unknown versions explicitly", () => {
  expect(() => parseDocument({ ...doc, schemaVersion: 2 })).toThrow(
    /Unsupported blueprint schema version/,
  );
});
it.each([
  { revision: -1 },
  { revision: 0.5 },
  { name: null },
  { id: "" },
  { updatedAt: "yesterday" },
  { selectedId: "a" },
])("rejects invalid metadata %j", (changes) => {
  expect(() => parseDocument({ ...doc, ...changes })).toThrow();
});
it.each([
  ["unknown type", { type: "Unknown" }],
  ["extra configuration", { template: "" }],
  ["missing prompt", { prompt: undefined }],
  ["duplicate id", { id: "b" }],
  ["mismatched id", { id: "other" }],
  ["duplicate key", { referenceKey: "codex_5" }],
  ["wrong type key", { referenceKey: "input_1" }],
  ["noncanonical key", { referenceKey: "codex_03" }],
  ["zero ordinal", { referenceKey: "codex_0" }],
  ["transient state", { dragging: false }],
] as const)("rejects %s", (...[, change]) => {
  expect(() =>
    parseDocument({
      ...doc,
      definition: {
        ...definition,
        nodes: { ...nodes, a: { ...nodes.a, ...change } },
      },
    }),
  ).toThrow();
});
it.each([
  ["bad name", [{ ...variable, name: "a.b" }]],
  ["duplicate", [variable, variable]],
  ["bad default", [{ ...variable, defaultValue: 1 }]],
] as const)("rejects %s in variables", (...[, variables]) => {
  const start = { ...nodes.start, variables };
  expect(() =>
    parseDocument({
      ...doc,
      definition: { ...definition, nodes: { ...nodes, start } },
    }),
  ).toThrow();
});
it.each([
  ["missing position", { positions: { a: positions.a } }],
  ["unknown position", { positions: { ...positions, unknown: positions.a } }],
  [
    "nonfinite position",
    { positions: { ...positions, a: { x: Infinity, y: 0 } } },
  ],
  ["unsafe key", { nodes: { ...nodes, ["__proto__"]: nodes.a } }],
  ["incomplete counters", { issued: { Input: 2, Codex: 5 } }],
  ["low counter", { issued: { ...issued, Codex: 4 } }],
  ["fractional counter", { issued: { ...issued, Input: 3.5 } }],
  ["unsafe counter", { issued: { ...issued, Input: 2 ** 53 } }],
  ["negative counter", { issued: { ...issued, Output: -1 } }],
  ["viewport", { viewport: {} }],
] as const)("rejects %s", (...[, change]) => {
  expect(() =>
    parseDocument({ ...doc, definition: { ...definition, ...change } }),
  ).toThrow();
});
it.each([
  ["missing", "b", "exist"],
  ["a", "missing", "exist"],
  ["end", "a", "Output"],
  ["b", "start", "Input"],
  ["b", "b", "itself"],
  ["a", "end", "outgoing"],
  ["start", "b", "incoming"],
  ["a", "b", "already connected"],
  ["b", "a", "cycle"],
])("checks %s to %s using the editor rule (%s)", (source, target, reason) => {
  const graph = {
    ...definition,
    links: [{ id: "edge", source: "a", target: "b" }],
  };
  expect(connectionError(graph, source, target)).toContain(reason);
  expect(() =>
    parseDocument({
      ...doc,
      definition: {
        ...graph,
        links: [...graph.links, { id: "new", source, target }],
      },
    }),
  ).toThrow(reason);
});
it("rejects duplicate connection IDs even on separate chains", () => {
  const duplicate = [
    { id: "edge", source: "start", target: "a" },
    { id: "edge", source: "b", target: "end" },
  ];
  expect(() =>
    serializeDocument({
      ...doc,
      definition: { ...definition, links: duplicate },
    }),
  ).toThrow(/Duplicate/);
});
it("terminates both predecessor walks on an already cyclic graph", () => {
  const graph = {
    nodes,
    links: [
      { id: "1", source: "a", target: "b" },
      { id: "2", source: "b", target: "a" },
    ],
  };
  expect(connectionError(graph, "a", "end")).toContain("cycle");
  expect(availableReferences(graph, "a").map((group) => group.id)).toEqual([
    "b",
  ]);
});
it("detects a cycle alongside a separate valid chain regardless of link order", () => {
  const mixed = [
    { id: "one", source: "start", target: "end" },
    { id: "two", source: "b", target: "a" },
    { id: "three", source: "a", target: "b" },
  ];
  for (const order of [mixed, mixed.toReversed()]) {
    expect(() =>
      parseDocument({ ...doc, definition: { ...definition, links: order } }),
    ).toThrow(/cycle/);
  }
  expect(
    parseDocument({
      ...doc,
      definition: { ...definition, links: links.toReversed() },
    }).definition.links,
  ).toEqual(links.toReversed());
});
