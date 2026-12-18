import process from "node:process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { startServer } from "../backend/dist/app/server.js";

const directory = mkdtempSync(join(tmpdir(), "tetrastar-e2e-"));
process.on("exit", () => rmSync(directory, { recursive: true, force: true }));
process.env.TETRASTAR_DATA_DIR = directory;
await startServer({
  executable: process.execPath,
  args: [
    fileURLToPath(new URL("../backend/test/codex-server.ts", import.meta.url)),
    "execution-gated",
  ],
});
