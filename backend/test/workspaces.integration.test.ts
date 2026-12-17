import { Buffer } from "node:buffer";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { buildApp } from "../src/app/app.ts";
import {
  MissingWorkspace,
  resolveDirectory,
  sqliteWorkspaceRepository,
  workspaceService,
  type Workspace,
} from "../src/modules/workspaces/index.ts";

const url = "/api/workspaces";
let directory: string;
let project: string;
let dbPath: string;
let app: ReturnType<typeof buildApp>;
const chooser = url + "/choose-directory";
const chooseDirectory = vi.fn<() => Promise<string | null>>();

beforeEach(() => {
  directory = realpathSync.native(
    mkdtempSync(join(tmpdir(), "tetrastar-workspaces-")),
  );
  project = join(directory, "project");
  mkdirSync(project);
  dbPath = join(directory, "app.sqlite");
  chooseDirectory.mockReset().mockResolvedValue(null);
  app = buildApp(dbPath, chooseDirectory);
});

afterEach(async () => {
  await app.close();
  rmSync(directory, { recursive: true, force: true });
});

function post(rootPath: string) {
  return app.inject({
    method: "POST",
    url,
    payload: { name: "Project", rootPath },
  });
}

async function create(path = project) {
  const response = await post(path);
  expect(response.statusCode).toBe(201);
  const workspace = response.json<Workspace>();
  expect(workspace).toMatchObject({
    name: "Project",
    revision: 1,
    createdAt: workspace.updatedAt,
  });
  expect(new Date(workspace.createdAt).toISOString()).toBe(workspace.createdAt);
  expect(response.headers.location).toBe(url + "/" + workspace.id);
  return workspace;
}

test("reopens updated metadata and deletes only the record at the current revision", async () => {
  const original = await create();
  const item = url + "/" + original.id;
  const replacement = join(directory, "new");
  mkdirSync(replacement);
  const file = join(replacement, "keep");
  writeFileSync(file, "untouched");
  const payload = { name: "New", expectedRevision: 1, rootPath: replacement };
  const response = await app.inject({ method: "PUT", url: item, payload });
  expect(response.statusCode).toBe(200);
  const updated = response.json<Workspace>();
  expect(new Date(updated.updatedAt).toISOString()).toBe(updated.updatedAt);
  expect(updated).toEqual({
    ...original,
    name: "New",
    revision: 2,
    rootPath: replacement,
    updatedAt: updated.updatedAt,
  });
  await app.close();
  app = buildApp(dbPath);
  expect((await app.inject(url)).json()).toEqual([updated]);
  expect((await app.inject(item + "/status")).json()).toEqual({
    available: true,
  });
  for (const method of ["PUT", "DELETE"] as const) {
    expect(
      (
        await app.inject({
          method,
          url: item,
          payload: method === "PUT" ? payload : { expectedRevision: 1 },
        })
      ).statusCode,
    ).toBe(409);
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
  expect((await app.inject(item + "/status")).statusCode).toBe(404);
  expect(readFileSync(file, "utf8")).toBe("untouched");
});

test("rejects malformed, forged and unusable input before storing anything", async () => {
  for (const change of [
    { name: " " },
    { id: "forged" },
    { revision: 1 },
    { rootPath: null },
    { name: "\0" },
  ]) {
    expect(
      (
        await app.inject({
          method: "POST",
          url,
          payload: { name: "A", rootPath: project, ...change },
        })
      ).statusCode,
    ).toBe(400);
  }
  for (const [path, code] of [
    ["relative", "invalid_path"],
    ["~/project", "invalid_path"],
    [project + "\0", "invalid_path"],
    [join(project, "missing"), "missing_directory"],
    [dbPath, "not_directory"],
  ] as const) {
    const response = await post(path);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code });
  }
  expect((await app.inject(url)).json()).toEqual([]);
});

test.skipIf(process.platform === "win32")(
  "rejects a symlink whose target would decode to another directory's name",
  async ({ skip }) => {
    const rawPath = Buffer.concat([
      Buffer.from(join(directory, "target-")),
      Buffer.from([0xff]),
    ]);
    const decodedPath = rawPath.toString("utf8");
    const alias = join(directory, "alias");
    try {
      mkdirSync(rawPath);
      symlinkSync(rawPath, alias, "dir");
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "EILSEQ")
        skip("Filesystem requires UTF-8 paths");
      throw error;
    }
    mkdirSync(decodedPath);
    expect(statSync(alias, { bigint: true }).ino).not.toBe(
      statSync(decodedPath, { bigint: true }).ino,
    );

    const response = await post(alias);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: "invalid_path" });
    expect((await app.inject(url)).json()).toEqual([]);
    expect((await create(decodedPath)).rootPath).toBe(decodedPath);
  },
);

test("returns only a validated folder from the system chooser and handles cancellation", async () => {
  const choose = () =>
    app.inject({ method: "POST", url: chooser, payload: {} });
  expect((await choose()).json()).toEqual({ rootPath: null });

  chooseDirectory.mockResolvedValueOnce(project + "/.");
  const selected = await choose();
  expect(selected.statusCode).toBe(200);
  expect(selected.json()).toEqual({ rootPath: project });
  expect(selected.headers["cache-control"]).toBe("no-store");

  chooseDirectory.mockResolvedValueOnce(dbPath);
  const invalid = await choose();
  expect(invalid.statusCode).toBe(400);
  expect(invalid.json()).toMatchObject({ code: "not_directory" });
  expect((await app.inject(url)).json()).toEqual([]);
});

test("rejects extra arguments and concurrent requests for the native dialog", async () => {
  const choose = (payload = {}) =>
    app.inject({ method: "POST", url: chooser, payload });
  expect((await choose({ path: project })).statusCode).toBe(400);
  expect(chooseDirectory).not.toHaveBeenCalled();

  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<string | null>();
  chooseDirectory.mockImplementationOnce(() => {
    started.resolve();
    return finish.promise;
  });
  const result = choose().then((response) => response);
  await started.promise;
  try {
    expect((await choose()).statusCode).toBe(409);
    expect(chooseDirectory).toHaveBeenCalledTimes(1);
  } finally {
    finish.resolve(null);
  }
  expect((await result).json()).toEqual({ rootPath: null });
  chooseDirectory.mockRejectedValueOnce(new Error("No display"));
  expect((await choose()).statusCode).toBe(503);
  expect((await choose()).statusCode).toBe(200);
});

test("rejects canonical duplicates on both insert and replacement", async () => {
  await create();
  expect((await post(project + "/.")).statusCode).toBe(409);
  const other = await create(directory);
  const item = url + "/" + other.id;
  expect(
    (
      await app.inject({
        method: "PUT",
        url: item,
        payload: { name: "Other", rootPath: project, expectedRevision: 1 },
      })
    ).statusCode,
  ).toBe(409);
  expect((await app.inject(item)).json()).toEqual(other);
});

test("keeps unavailable metadata editable and validates replacements", async () => {
  const original = await create();
  const item = url + "/" + original.id;
  rmSync(project, { recursive: true });
  expect((await app.inject(item + "/status")).json()).toMatchObject({
    available: false,
    code: "missing_directory",
  });
  expect((await app.inject(url)).json()).toEqual([original]);
  const payload = { name: "Offline", expectedRevision: 1 };
  const result = await app.inject({ method: "PUT", url: item, payload });
  expect(result.json()).toMatchObject({
    name: "Offline",
    revision: 2,
    rootPath: project,
  });
  writeFileSync(project, "file");
  expect((await app.inject(item + "/status")).json()).toMatchObject({
    code: "not_directory",
  });
  for (const expectedRevision of ["2", 2.5, -1, 2]) {
    expect(
      (
        await app.inject({
          method: "PUT",
          url: item,
          payload: { ...payload, expectedRevision, rootPath: dbPath },
        })
      ).statusCode,
    ).toBe(400);
  }
  expect((await app.inject(item)).json()).toEqual(result.json());
});

test("pins the canonical target and refuses redirection during context resolution", async ({
  skip,
}) => {
  const alias = join(directory, "alias");
  try {
    symlinkSync(project, alias, "dir");
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      ["EPERM", "EACCES", "ENOSYS", "ENOTSUP"].includes(String(error.code))
    )
      skip("Directory symlinks unavailable");
    throw error;
  }
  const workspace = await create(alias);
  expect(workspace.rootPath).toBe(project);
  expect((await post(project)).statusCode).toBe(409);
  using db = new DatabaseSync(dbPath);
  const service = workspaceService(
    sqliteWorkspaceRepository(db),
    resolveDirectory,
  );
  const { id } = workspace;
  await expect(service.resolveExecutionContext(id)).resolves.toEqual({
    id,
    revision: 1,
    workingDirectory: project,
  });
  await expect(
    service.resolveExecutionContext("unknown"),
  ).rejects.toBeInstanceOf(MissingWorkspace);
  rmSync(project, { recursive: true });
  await expect(service.resolveExecutionContext(id)).rejects.toMatchObject({
    code: "missing_directory",
  });
  symlinkSync(directory, project, "dir");
  await expect(service.resolveExecutionContext(id)).rejects.toMatchObject({
    code: "target_changed",
  });
  expect((await app.inject(url + "/" + id + "/status")).json()).toMatchObject({
    available: false,
    code: "target_changed",
  });
  expect(service.get(id)).toEqual(workspace);
});

test("conditional writes protect against changes during path validation", async () => {
  const original = await create();
  using db = new DatabaseSync(dbPath);
  const repository = sqliteWorkspaceRepository(db);
  const service = workspaceService(repository, resolveDirectory);
  const pending = service.update(original.id, 1, "stale", directory);
  const latest = await service.update(original.id, 1, "current");
  await expect(pending).rejects.toThrow();
  expect(repository.remove(original.id, 1)).toBe(false);
  expect(service.get(original.id)).toEqual(latest);
});

test("requires local same-origin requests and JSON mutations", async () => {
  for (const headers of [
    { host: "foreign.test" },
    { origin: "http://localhost:9000" },
    { "sec-fetch-site": "cross-site" },
  ]) {
    expect((await app.inject({ url, headers })).statusCode).toBe(403);
    expect(
      (await app.inject({ method: "POST", url: chooser, headers, payload: {} }))
        .statusCode,
    ).toBe(403);
  }
  for (const method of ["POST", "PUT", "DELETE"] as const) {
    expect(
      (
        await app.inject({
          method,
          url: method === "POST" ? url : url + "/id",
          payload: "text",
        })
      ).statusCode,
    ).toBe(415);
  }
  const host = "127.0.0.1:5173";
  expect(
    (
      await app.inject({
        method: "POST",
        url,
        headers: { host, origin: "http://" + host },
        payload: { name: "Test", rootPath: project },
      })
    ).statusCode,
  ).toBe(201);
});
