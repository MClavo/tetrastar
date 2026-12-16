import { expect, expectTypeOf, it } from "vitest";
import {
  createNode,
  connectionError,
  type Blueprint,
  type Variable,
} from "./domain/blueprint";
import { addNode, connect, deleteElement } from "./state";

const chain: Blueprint = {
  name: "Draft",
  nodes: {
    start: createNode("start", "Input", 1),
    a: createNode("a", "Codex", 1),
    b: createNode("b", "Codex", 2),
    c: createNode("c", "Codex", 3),
    end: createNode("end", "Output", 1),
  },
  links: [
    { id: "first", source: "a", target: "b" },
    { id: "second", source: "b", target: "c" },
  ],
};

it("preserves readonly keys and the selected node type", () => {
  const codex = createNode("2", "Codex", 1);
  expectTypeOf(codex)
    .pick<"referenceKey">()
    .toEqualTypeOf<{ readonly referenceKey: string }>();
  expectTypeOf(codex.type).toEqualTypeOf<"Codex">();
  expectTypeOf(codex.prompt).toBeString();
  expectTypeOf(createNode("1", "Input", 1).variables).toEqualTypeOf<
    readonly Variable[]
  >();
  expectTypeOf(createNode("3", "Output", 1).template).toBeString();
});
it("creates only the configuration for each node type", () => {
  expect(createNode("1", "Input", 1)).toEqual({
    id: "1",
    variables: [],
    referenceKey: "input_1",
    name: "Input",
    type: "Input",
  });
  expect(createNode("2", "Codex", 1)).toEqual({
    id: "2",
    referenceKey: "codex_1",
    name: "Codex",
    type: "Codex",
    prompt: "",
  });
  expect(createNode("3", "Output", 1)).toEqual({
    id: "3",
    template: "",
    referenceKey: "output_1",
    name: "Output",
    type: "Output",
  });
});
it.each([
  ["start", "a"],
  ["c", "end"],
  ["start", "end"],
])("allows %s to %s in an incomplete graph", (source, target) => {
  expect(connectionError(chain, source, target)).toBeNull();
});
it.each([
  ["missing", "end", "exist"],
  ["start", "missing", "exist"],
  ["a", "a", "itself"],
  ["a", "b", "already connected"],
  ["c", "a", "cycle"],
  ["end", "a", "Output"],
  ["c", "start", "Input"],
  ["a", "end", "outgoing"],
  ["start", "c", "incoming"],
])("rejects %s to %s (%s)", (source, target, reason) => {
  expect(connectionError(chain, source, target)).toContain(reason);
});
it("rejects a cycle at the mutation boundary and frees both ports on deletion", () => {
  const a = addNode("Codex", { x: 0, y: 0 });
  const b = addNode("Codex", { x: 100, y: 0 });
  const c = addNode("Codex", { x: 200, y: 0 });
  expect(connect(a, b)).toBeNull();
  expect(connect(b, c)).toBeNull();
  expect(connect(c, a)).toContain("cycle");
  deleteElement(b);
  expect(connect(a, b)).toContain("exist");
  expect(connect(a, c)).toBeNull();
});
