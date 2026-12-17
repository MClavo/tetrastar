import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { assert, expect, it, vi } from "vitest";
import { schemaVersion, serializeDocument } from "@tetrastar/blueprints";
import {
  addNode,
  connect,
  deleteElement,
  extractDraft,
  renameBlueprint,
  restoreDocument,
  saveVariable,
  setPrompt,
  updateLayout,
  useEditorError,
  useLayout,
  useSelectedId,
} from "./state";

// Read the current client snapshot through the public hooks.
vi.spyOn(React, "useSyncExternalStore").mockImplementation(
  (...[, getSnapshot]) => getSnapshot(),
);

it("restores only durable fields and continues issuing keys after deletion", () => {
  const position = { x: -10, y: 15 };
  renameBlueprint("Review");
  const input = addNode("Input", position);
  assert(input);
  saveVariable(input, {
    name: "topic",
    description: "",
    required: false,
    defaultValue: "",
  });
  const codex = addNode("Codex", position);
  assert(codex);
  setPrompt(codex, "{{input_1.topic}} {{broken");
  connect(input, codex);
  const retired = addNode("Codex", position);
  assert(retired);
  deleteElement(retired);
  const moved = { x: 100, y: 70 };
  updateLayout(codex, {
    position: moved,
    dragging: true,
    dimensions: { width: 10, height: 20 },
  });
  expect(connect(codex, codex)).toContain("itself");
  const draft = extractDraft();
  expect(draft.definition.positions).toStrictEqual({
    [input]: position,
    [codex]: moved,
  });
  const json = serializeDocument({
    ...draft,
    schemaVersion,
    id: "draft",
    revision: 0,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  });
  renameBlueprint("Temporary");
  deleteElement(input);
  addNode("Output", position);
  connect(codex, codex);
  const before = extractDraft();
  expect(() => restoreDocument({ ...draft, schemaVersion: 9 })).toThrow();
  expect(extractDraft()).toStrictEqual(before);
  restoreDocument(JSON.parse(json));
  expect(extractDraft()).toStrictEqual(draft);
  const expectedLayout = {
    [input]: { position },
    [codex]: { position: moved },
  };
  function Probe() {
    expect(useLayout()).toStrictEqual(expectedLayout);
    expect(useSelectedId()).toBeNull();
    expect(useEditorError()).toBeNull();
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  const next = addNode("Codex", position);
  assert(next);
  expect(extractDraft().definition.nodes[next]?.referenceKey).toBe("codex_3");
  saveVariable(input, { name: "extra", description: "", required: false });
  expect(extractDraft().definition.nodes[input]).toMatchObject({
    variables: [{ name: "topic" }, { name: "extra" }],
  });
});
