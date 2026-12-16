import { expect, it } from "vitest";
import {
  createNode,
  connectionError,
  type Blueprint,
} from "./domain/blueprint";
import { addNode, connect, deleteElement } from "./state";

const chain: Blueprint = {
  name: "Draft",
  nodes: {
    start: createNode("start", "Input"),
    a: createNode("a", "Codex"),
    b: createNode("b", "Codex"),
    c: createNode("c", "Codex"),
    end: createNode("end", "Output"),
  },
  links: [
    { id: "first", source: "a", target: "b" },
    { id: "second", source: "b", target: "c" },
  ],
};

it("creates only the configuration for each node type", () => {
  expect(createNode("1", "Input")).toEqual({
    id: "1",
    name: "Input",
    type: "Input",
  });
  expect(createNode("2", "Codex")).toEqual({
    id: "2",
    name: "Codex",
    type: "Codex",
    prompt: "",
  });
  expect(createNode("3", "Output")).toEqual({
    id: "3",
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
