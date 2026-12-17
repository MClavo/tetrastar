import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { buildApp } from "../src/app/app.ts";
import { openDatabase } from "../src/shared/sqlite/index.ts";

let directory: string;
let path: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "tetrastar-sqlite-"));
  path = join(directory, "test.sqlite");
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(directory, { recursive: true, force: true });
});

test.each([-1, 99])(
  "rejects database version %i and closes the connection",
  (version) => {
    using fixture = new DatabaseSync(path);
    fixture.exec(`PRAGMA user_version = ${version}`);
    const close = vi.spyOn(DatabaseSync.prototype, "close");

    expect(() => buildApp(path)).toThrow(
      "Unsupported Tetrastar database version.",
    );
    expect(close).toHaveBeenCalledTimes(1);
    expect(close.mock.contexts[0]).toMatchObject({ isOpen: false });
    expect(fixture.prepare("PRAGMA user_version").get()?.user_version).toBe(
      version,
    );
  },
);

test("rolls back earlier schema and data changes when a later migration fails", () => {
  using fixture = new DatabaseSync(path);
  fixture.exec(
    "CREATE TABLE existing (value TEXT); INSERT INTO existing VALUES ('original')",
  );

  expect(() =>
    openDatabase(path, [
      "CREATE TABLE added (value TEXT); UPDATE existing SET value = 'changed';",
      "CREATE TABLE existing (value TEXT);",
    ]),
  ).toThrow(/existing already exists/);

  expect(fixture.prepare("PRAGMA user_version").get()?.user_version).toBe(0);
  expect(fixture.prepare("SELECT value FROM existing").get()?.value).toBe(
    "original",
  );
  expect(
    fixture
      .prepare("SELECT name FROM sqlite_schema WHERE name = 'added'")
      .get(),
  ).toBeUndefined();
});

test("rejects a conflicting version 0 schema without advancing the version", () => {
  using fixture = new DatabaseSync(path);
  fixture.exec("CREATE TABLE blueprints (original TEXT)");

  expect(() => buildApp(path)).toThrow(/blueprints already exists/);
  expect(fixture.prepare("PRAGMA user_version").get()?.user_version).toBe(0);
});

test("rejects a corrupt database file and preserves its contents", () => {
  writeFileSync(path, "not a database");
  expect(() => buildApp(path)).toThrow();
  expect(readFileSync(path, "utf8")).toBe("not a database");
});

test("closes the connection if repository setup fails after migration", () => {
  using fixture = new DatabaseSync(path);
  fixture.exec("PRAGMA user_version = 1");
  const close = vi.spyOn(DatabaseSync.prototype, "close");

  expect(() => buildApp(path)).toThrow(/no such table: blueprints/);
  expect(close).toHaveBeenCalledTimes(1);
  expect(close.mock.contexts[0]).toMatchObject({ isOpen: false });
});

test("Fastify shutdown closes the SQLite connection", async ({
  onTestFinished,
}) => {
  const close = vi.spyOn(DatabaseSync.prototype, "close");
  const app = buildApp(path);
  onTestFinished(() => app.close());
  expect((await app.inject("/api/blueprints")).statusCode).toBe(200);
  expect(close).not.toHaveBeenCalled();

  await app.close();

  expect(close).toHaveBeenCalledTimes(1);
  expect(close.mock.contexts[0]).toMatchObject({ isOpen: false });
});
