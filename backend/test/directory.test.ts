import { realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { expect, test, vi } from "vitest";
import { resolveDirectory } from "../src/modules/workspaces/index.ts";

// Permission bits are unreliable for privileged test runners and Windows.
vi.mock(import("node:fs/promises"), async (importOriginal) => ({
  ...(await importOriginal()),
  realpath: vi.fn(),
}));

test.each([
  ["EACCES", "permission_denied"],
  ["EPERM", "permission_denied"],
  ["EIO", "filesystem_error"],
])("classifies %s without exposing native errors", async (code, expected) => {
  vi.mocked(realpath).mockRejectedValueOnce(
    Object.assign(new Error("private details"), { code }),
  );
  const result = resolveDirectory(tmpdir());
  await expect(result).rejects.not.toThrow("private details");
  await expect(result).rejects.toMatchObject({
    code: expected,
  });
});
