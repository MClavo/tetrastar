import { expect, test } from "vitest";
import { initialRegistry, registry } from "./registry";

const first = { id: "a", name: "A", revision: 1, rootPath: "/a" };
const second = { id: "b", name: "B", revision: 1, rootPath: "/b" };
const listed = registry(initialRegistry, {
  type: "listed",
  generation: 0,
  rows: [first, second],
});
const ready = registry(listed, {
  type: "checked",
  generation: 0,
  id: "a",
  status: { available: true },
});
const selected = registry(ready, { type: "select", id: "a" });

test("only checked, available rows can be selected and late checks cannot restore selection", () => {
  expect(registry(selected, { type: "select", id: "b" })).toBe(selected);
  const both = registry(selected, {
    type: "checked",
    generation: 0,
    id: "b",
    status: { available: true },
  });
  const switched = registry(both, { type: "select", id: "b" });
  const late = registry(switched, {
    type: "checked",
    generation: 0,
    id: "a",
    status: { available: false, reason: "missing" },
  });
  expect(late.selected).toBe("b");
  expect(registry(late, { type: "select", id: "a" })).toBe(late);
  expect(registry(late, { type: "select", id: null }).selected).toBeNull();
});
test("a write invalidates prior lists, checks and failures and retains selection by ID", () => {
  const saved = registry(selected, {
    type: "saved",
    workspace: { ...first, name: "Renamed", revision: 2 },
  });
  expect(saved.selected).toBe("a");
  expect(saved.rows[0]?.name).toBe("Renamed");
  expect(registry(saved, { type: "listed", generation: 0, rows: [] })).toBe(
    saved,
  );
  expect(
    registry(saved, {
      type: "checked",
      generation: 0,
      id: "a",
      status: { available: true },
    }),
  ).toBe(saved);
  expect(registry(saved, { type: "failed", generation: 0 })).toBe(saved);
  const failed = registry(saved, { type: "failed", generation: 1 });
  expect(failed.selected).toBe("a");
  expect(registry(failed, { type: "deleted", id: "b" }).selected).toBe("a");
  expect(registry(failed, { type: "deleted", id: "a" }).selected).toBeNull();
  expect(
    registry(saved, { type: "listed", generation: 1, rows: [second] }).selected,
  ).toBeNull();
});

test("a registry refresh preserves a rename and clears selection when the directory changes", () => {
  const refreshing = registry(selected, { type: "refresh" });
  const renamed = { ...first, name: "Renamed", revision: 2 };
  const afterRename = registry(refreshing, {
    type: "listed",
    generation: refreshing.generation,
    rows: [renamed],
  });
  expect(afterRename.selected).toBe(first.id);

  const afterMove = registry(registry(afterRename, { type: "refresh" }), {
    type: "listed",
    generation: refreshing.generation + 1,
    rows: [{ ...renamed, rootPath: "/moved", revision: 3 }],
  });
  expect(afterMove.selected).toBeNull();
  const available = registry(afterMove, {
    type: "checked",
    generation: afterMove.generation,
    id: first.id,
    status: { available: true },
  });
  expect(available.selected).toBeNull();
  expect(registry(available, { type: "select", id: first.id }).selected).toBe(
    first.id,
  );
});
