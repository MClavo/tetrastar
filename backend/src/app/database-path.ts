import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

export function databasePath() {
  if (process.env.NODE_ENV === "test") return ":memory:";
  const directory = resolve(
    import.meta.dirname,
    "../../..",
    process.env.TETRASTAR_DATA_DIR || resolve(homedir(), ".tetrastar"),
  );
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  return resolve(directory, "blueprints.sqlite");
}
