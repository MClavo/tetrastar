import console from "node:console";
import process from "node:process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import fastifyStatic from "@fastify/static";
import { buildApp } from "../backend/dist/app/app.js";

const directory = mkdtempSync(join(tmpdir(), "tetrastar-e2e-"));
process.on("exit", () => rmSync(directory, { recursive: true, force: true }));
const app = buildApp(join(directory, "blueprints.sqlite"), undefined, {
  executable: process.execPath,
  args: [
    fileURLToPath(new URL("../backend/test/codex-server.ts", import.meta.url)),
    "execution-gated",
  ],
});
function shutdown() {
  app.close().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
try {
  await app.register(fastifyStatic, {
    root: fileURLToPath(new URL("../frontend/dist", import.meta.url)),
  });
  const address = await app.listen({
    host: "127.0.0.1",
    port: Number(process.env.PORT ?? 5174),
  });
  console.log("Tetrastar test server listening on", address);
} catch (error) {
  await app.close();
  throw error;
}
