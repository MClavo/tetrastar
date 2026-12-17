import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createNode, parseDocument } from "@tetrastar/blueprints";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app/app.ts";
import { openBlueprintDatabase } from "../src/modules/blueprints/index.ts";

const url = "/api/blueprints";
const nodes = {
  a: {
    ...createNode("a", "Input", 2),
    variables: [
      { name: "task", description: "Task", required: true, defaultValue: "" },
    ],
  },
  b: { ...createNode("b", "Codex", 3), prompt: " {{input_2.task}}\n{{broken" },
  c: { ...createNode("c", "Output", 1), template: "{{missing.output}}" },
};
const definition = {
  nodes,
  links: [{ id: "edge", source: "a", target: "b" }],
  positions: { a: { x: -2.5, y: 1 }, b: { x: 12, y: 14 }, c: { x: 5, y: 9 } },
  issued: { Input: 2, Codex: 8, Output: 1 },
};
const draft = { name: "My 🎨 draft", schemaVersion: 1, definition };
let directory: string;
let path: string;
let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "tetrastar-"));
  path = join(directory, "test.sqlite");
  app = buildApp(path);
});
afterEach(async () => {
  await app.close();
  rmSync(directory, { recursive: true, force: true });
});

async function create() {
  const response = await app.inject({ method: "POST", url, payload: draft });
  expect(response.statusCode).toBe(201);
  const document = parseDocument(response.json());
  expect(document).toMatchObject({ ...draft, revision: 1 });
  expect(response.headers.location).toBe(url + "/" + document.id);
  return document;
}

test("migrates once, stores only the definition as JSON and reopens complete drafts", async () => {
  const document = await create();
  const item = url + "/" + document.id;
  await app.close();
  const db = new DatabaseSync(path);
  try {
    expect(db.prepare("PRAGMA user_version").get()?.user_version).toBe(1);
    expect(
      db.prepare("SELECT definition FROM blueprints").get()?.definition,
    ).toBe(JSON.stringify(definition));
  } finally {
    db.close();
  }
  app = buildApp(path);
  expect((await app.inject(item)).json()).toEqual(document);
  const { definition: saved, ...metadata } = document;
  expect(saved).toEqual(definition);
  expect((await app.inject(url)).json()).toEqual([metadata]);
  const payload = {
    ...draft,
    name: "Revised",
    definition: { ...definition, links: [] },
    expectedRevision: 1,
  };
  const result = await app.inject({ method: "PUT", url: item, payload });
  expect(result.statusCode).toBe(200);
  const updated = parseDocument(result.json());
  expect(updated).toEqual({
    ...document,
    updatedAt: updated.updatedAt,
    name: "Revised",
    revision: 2,
    definition: payload.definition,
  });
  for (const method of ["PUT", "DELETE"] as const) {
    const stale = await app.inject({
      method,
      url: item,
      payload: method === "PUT" ? payload : { expectedRevision: 1 },
    });
    expect(stale.statusCode).toBe(409);
  }
  expect((await app.inject(item)).json()).toEqual(updated);
  expect(
    (
      await app.inject({
        method: "DELETE",
        url: item,
        payload: { expectedRevision: 2 },
      })
    ).statusCode,
  ).toBe(204);
  expect((await app.inject(item)).statusCode).toBe(404);
  expect((await app.inject(url)).json()).toEqual([]);
});

test("conditional SQL prevents stale writes across independent connections", async () => {
  const doc = await create();
  const first = openBlueprintDatabase(path);
  const second = openBlueprintDatabase(path);
  try {
    const updated = { ...doc, name: "Winner", revision: 2 };
    expect(first.repository.replace(updated, 1)).toBe(true);
    expect(second.repository.replace({ ...updated, name: "Lost" }, 1)).toBe(
      false,
    );
    expect(second.repository.remove(doc.id, 1)).toBe(false);
    expect(second.repository.find(doc.id)).toEqual(updated);
  } finally {
    first.close();
    second.close();
  }
});

test("rejects malformed or forged requests and reference regressions atomically", async () => {
  const doc = await create();
  const item = url + "/" + doc.id;
  for (const change of [
    { id: "forged" },
    { revision: 42 },
    { expectedRevision: 1.5 },
    { expectedRevision: "1" },
    { definition: { ...definition, positions: {} } },
    {
      definition: { ...definition, issued: { ...definition.issued, Codex: 7 } },
    },
    {
      definition: {
        ...definition,
        nodes: { ...nodes, b: createNode("b", "Codex", 4) },
      },
    },
    {
      definition: {
        ...definition,
        nodes: { ...nodes, d: createNode("d", "Codex", 7) },
        positions: { ...definition.positions, d: { x: 1, y: 1 } },
      },
    },
  ]) {
    const result = await app.inject({
      method: "PUT",
      url: item,
      payload: { ...draft, expectedRevision: 1, ...change },
    });
    expect(result.statusCode).toBe(400);
  }
  expect(
    (await app.inject({ method: "DELETE", url: item, payload: {} })).statusCode,
  ).toBe(400);
  expect(
    (
      await app.inject({
        method: "POST",
        url,
        payload: { ...draft, schemaVersion: 9 },
      })
    ).statusCode,
  ).toBe(422);
  expect(
    (
      await app.inject({
        method: "POST",
        url,
        payload: { ...draft, definition: {} },
      })
    ).statusCode,
  ).toBe(400);
  expect((await app.inject(item)).json()).toEqual(doc);
  expect((await app.inject(url)).json()).toHaveLength(1);
});

test("blocks cross-origin, foreign host and simple form-like writes", async () => {
  for (const headers of [
    { origin: "https://other.example" },
    { host: "other.example" },
    { "sec-fetch-site": "cross-site" },
  ]) {
    expect(
      (await app.inject({ method: "POST", url, payload: draft, headers }))
        .statusCode,
    ).toBe(403);
  }
  expect(
    (
      await app.inject({
        method: "POST",
        url,
        payload: JSON.stringify(draft),
        headers: { "content-type": "text/plain" },
      })
    ).statusCode,
  ).toBe(415);
  expect((await app.inject(url)).json()).toEqual([]);
});

test("does not overwrite unsupported or corrupt data or leak storage details", async () => {
  const doc = await create();
  const item = url + "/" + doc.id;
  const db = new DatabaseSync(path);
  try {
    db.exec("UPDATE blueprints SET schemaVersion = 2");
    expect((await app.inject(item)).statusCode).toBe(422);
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: item,
          payload: { expectedRevision: 1 },
        })
      ).statusCode,
    ).toBe(422);
    db.exec("UPDATE blueprints SET schemaVersion = 1, definition = '{}'");
    expect((await app.inject(item)).statusCode).toBe(500);
    expect(
      (
        await app.inject({
          method: "PUT",
          url: item,
          payload: { ...draft, expectedRevision: 1 },
        })
      ).statusCode,
    ).toBe(500);
    expect(
      db.prepare("SELECT definition FROM blueprints").get()?.definition,
    ).toBe("{}");
    db.exec("DROP TABLE blueprints");
    const failure = await app.inject(url);
    expect(failure.statusCode).toBe(500);
    expect(failure.body).not.toMatch(/sqlite|no such table|test\.sqlite/i);
    expect(failure.body).not.toContain(directory);
  } finally {
    db.close();
  }
});

test("lists healthy documents and reports incompatible or invalid metadata", async () => {
  const { definition: saved, ...healthy } = await create();
  const future = await create();
  const invalid = await create();
  const db = new DatabaseSync(path);
  try {
    db.prepare("UPDATE blueprints SET schemaVersion = ? WHERE id = ?").run(
      9223372036854775807n,
      future.id,
    );
    db.prepare("UPDATE blueprints SET updatedAt = ? WHERE id = ?").run(
      "invalid timestamp",
      invalid.id,
    );
  } finally {
    db.close();
  }

  const result = await app.inject(url);
  expect(result.statusCode).toBe(200);
  expect(result.headers["tetrastar-unavailable-blueprints"]).toBe("2");
  expect(result.json()).toEqual([healthy]);
  expect((await app.inject(url + "/" + healthy.id)).json()).toEqual({
    ...healthy,
    definition: saved,
  });
  expect((await app.inject(url + "/" + future.id)).statusCode).toBe(422);
  expect((await app.inject(url + "/" + invalid.id)).statusCode).toBe(500);
});

test("fails closed on unknown database versions, conflicting schemas and corrupt files", () => {
  const file = join(directory, "other.sqlite");
  const db = new DatabaseSync(file);
  db.exec("PRAGMA user_version = 99");
  expect(() => buildApp(file)).toThrow(/database version/);
  db.exec("PRAGMA user_version = 0; CREATE TABLE blueprints (original TEXT)");
  expect(() => buildApp(file)).toThrow();
  expect(db.prepare("PRAGMA user_version").get()?.user_version).toBe(0);
  db.close();
  const corrupt = join(directory, "broken.sqlite");
  writeFileSync(corrupt, "not a database");
  expect(() => buildApp(corrupt)).toThrow();
  expect(readFileSync(corrupt, "utf8")).toBe("not a database");
});
