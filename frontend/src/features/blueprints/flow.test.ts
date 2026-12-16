import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { useLayout, useLinks, useNodes } from "./state";
import { createNode } from "@tetrastar/blueprints";
import { projectEdge } from "./flow";
import { nodeLabels } from "./labels";

it("protects the initial collections exposed by the selector hooks", () => {
  function Probe() {
    const nodes = useNodes();
    const links = useLinks();
    const layout = useLayout();
    for (const collection of [nodes, links, layout]) {
      expect(Object.isFrozen(collection)).toBe(true);
      expect(Reflect.set(collection, "unexpected", true)).toBe(false);
    }
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
});

it("reuses edges across prompt edits and updates their labels and selection when needed", () => {
  const a = createNode("a", "Input", 1);
  const b = {
    id: "b",
    referenceKey: "codex_1",
    type: "Codex",
    name: "Codex",
    prompt: "",
  } as const;
  const c = createNode("c", "Output", 3);
  const first = { id: "first", source: "a", target: "b" };
  const second = { id: "second", source: "b", target: "c" };
  const labels = nodeLabels({ a, b, c });
  const edge = projectEdge(first, labels, false);
  const other = projectEdge(second, labels, false);
  const edited = nodeLabels({ a, b: { ...b, prompt: "Write a summary" }, c });
  expect(projectEdge(first, edited, false)).toBe(edge);
  expect(projectEdge(second, edited, false)).toBe(other);
  const renamed = nodeLabels({ a: { ...a, name: "Start" }, b, c });
  expect(projectEdge(first, renamed, false).ariaLabel).toBe("Start to Codex");
  expect(projectEdge(second, renamed, false)).toBe(other);
  expect(projectEdge(second, renamed, true).selected).toBe(true);
});

it("distinguishes blank names without colliding with an explicit numbered name", () => {
  const labels = nodeLabels({
    a: { ...createNode("a", "Codex", 1), name: "" },
    b: { ...createNode("b", "Codex", 2), name: " " },
    c: { ...createNode("c", "Codex", 3), name: "Unnamed Codex (1)" },
  });
  expect(labels.get("c")).toBe("Unnamed Codex (1)");
  expect(new Set(labels.values()).size).toBe(3);
});
