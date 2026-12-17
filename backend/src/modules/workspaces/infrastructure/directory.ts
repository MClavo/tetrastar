import { isUtf8 } from "node:buffer";
import { access, constants, realpath, stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { DirectoryError } from "../application/workspaces.ts";

export async function resolveDirectory(path: string): Promise<string> {
  if (
    !isAbsolute(path) ||
    !path.isWellFormed() ||
    path.includes("\0") ||
    (process.platform === "win32" &&
      !/^(?:[a-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)/i.test(path))
  )
    throw new DirectoryError("invalid_path");

  try {
    const canonical =
      process.platform === "win32"
        ? await realpath(path)
        : await realpath(path, { encoding: "buffer" });
    if (typeof canonical !== "string" && !isUtf8(canonical))
      throw new DirectoryError("invalid_path");
    const root = canonical.toString();
    if (!(await stat(root)).isDirectory())
      throw new DirectoryError("not_directory");
    await access(root, constants.R_OK | constants.X_OK);
    return root;
  } catch (error) {
    if (error instanceof DirectoryError) throw error;
    const code =
      error instanceof Error && "code" in error ? error.code : undefined;
    switch (code) {
      case "ENOENT":
        throw new DirectoryError("missing_directory");
      case "ENOTDIR":
        throw new DirectoryError("not_directory");
      case "EPERM":
      case "EACCES":
        throw new DirectoryError("permission_denied");
      case "EINVAL":
      case "ENAMETOOLONG":
      case "ELOOP":
        throw new DirectoryError("invalid_path");
      default:
        throw new DirectoryError("filesystem_error");
    }
  }
}
