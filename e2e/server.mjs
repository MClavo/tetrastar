import process from "node:process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const directory = mkdtempSync(join(tmpdir(), "tetrastar-e2e-"));
process.on("exit", () => rmSync(directory, { recursive: true, force: true }));
process.env.TETRASTAR_DATA_DIR = directory;
await import("../backend/dist/app/server.js");
