import { assert, expect, it } from "vitest";
import { addNode, connect, deleteElement } from "./state";

it("rejects a cycle at the mutation boundary and frees both ports on deletion", () => {
  const a = addNode("Codex", { x: 0, y: 0 });
  const b = addNode("Codex", { x: 100, y: 0 });
  const c = addNode("Codex", { x: 200, y: 0 });
  assert(a && b && c);
  expect(connect(a, b)).toBeNull();
  expect(connect(b, c)).toBeNull();
  expect(connect(c, a)).toContain("cycle");
  deleteElement(b);
  expect(connect(a, b)).toContain("exist");
  expect(connect(a, c)).toBeNull();
});
