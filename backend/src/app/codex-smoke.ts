import { buildApp } from "./app.ts";
import { databasePath } from "./database-path.ts";
import { CodexError } from "../modules/codex/index.ts";

const workspaceId = process.argv[2];
if (!workspaceId) throw new Error("Provide a registered workspace ID.");
const app = buildApp(databasePath());
function shutdown() {
  app.close().catch(() => {
    process.exitCode = 1;
  });
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
try {
  const session = await app.codex.open(workspaceId, { readOnly: true });
  const result = await session.run(
    "Do not use tools, inspect files or make changes. Reply exactly TETRASTAR_OK.",
    (event) => console.log(event.type),
  );
  if (result.status === "failed") throw result.error;
  if (
    result.status !== "completed" ||
    result.output.trim() !== "TETRASTAR_OK"
  ) {
    console.error("Smoke test did not receive the expected answer.");
    process.exitCode = 1;
  } else console.log("TETRASTAR_OK");
} catch (error) {
  console.error(
    error instanceof CodexError
      ? error.message
      : "Could not resolve workspace or start session.",
  );
  process.exitCode = 1;
} finally {
  await app.close();
}
