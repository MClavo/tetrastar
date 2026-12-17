import { afterEach, expect, test, vi } from "vitest";
import {
  checkDirectory,
  deleteWorkspace,
  listWorkspaces,
  saveWorkspace,
} from "./workspaces";

const row = {
  id: "a9247089-745d-42fc-a123-e90120895ff4",
  name: "Local",
  rootPath: "/tmp/project",
  revision: 2,
  createdAt: "2026-12-17T01:00:00.000Z",
  updatedAt: "2026-12-17T02:00:00.000Z",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

function respond(data: unknown, status = 200) {
  const fetch = vi.fn().mockResolvedValue(Response.json(data, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

test.each(
  [
    null,
    [row, row],
    [{ ...row, id: ".." }],
    [{ ...row, name: " " }],
    [{ ...row, rootPath: "relative" }],
    [{ ...row, updatedAt: "bad" }],
    [{ ...row, revision: 0 }],
  ].map((data) => ({ data })),
)("rejects malformed or ambiguous listings %#", async ({ data }) => {
  respond(data);
  await expect(listWorkspaces()).rejects.toThrow();
});
test("rejects a malformed status and unsafe IDs", async () => {
  const fetch = respond({ available: "true" });
  await expect(checkDirectory("..")).rejects.toThrow();
  await expect(checkDirectory(row.id)).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
});
test("checks identity and revision and submits the original revision", async () => {
  const draft = { name: row.name, rootPath: row.rootPath };
  const fetch = respond({ ...row, revision: 3 });
  await expect(saveWorkspace(draft, row)).resolves.toMatchObject({
    revision: 3,
  });
  expect(fetch).toHaveBeenCalledWith(
    "/api/workspaces/" + row.id,
    expect.objectContaining({
      method: "PUT",
      body: JSON.stringify({ ...draft, expectedRevision: 2 }),
    }),
  );
  respond(row);
  await expect(saveWorkspace(draft, row)).rejects.toThrow();
  respond({ ...row, id: crypto.randomUUID(), revision: 3 });
  await expect(saveWorkspace(draft, row)).rejects.toThrow();
  respond({});
  await expect(deleteWorkspace(row)).rejects.toThrow();
});
