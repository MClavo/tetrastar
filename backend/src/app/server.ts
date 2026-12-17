import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import { buildApp } from "./app.ts";
import { databasePath } from "./database-path.ts";

const app = buildApp(databasePath());
function shutdown() {
  app.close().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
try {
  if (process.argv.includes("--serve-ui")) {
    await app.register(fastifyStatic, {
      root: resolve(import.meta.dirname, "../../../frontend/dist"),
    });
  }

  const address = await app.listen({
    host: "127.0.0.1",
    port: Number(process.env.PORT ?? 3000),
  });
  console.log("Tetrastar listening on", address);
} catch (error) {
  await app.close();
  throw error;
}
