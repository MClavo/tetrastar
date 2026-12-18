import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import { buildApp } from "./app.ts";
import { databasePath } from "./database-path.ts";

export async function startServer(
  codexOptions?: Parameters<typeof buildApp>[2],
) {
  const app = buildApp(databasePath(), undefined, codexOptions);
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
}

if (import.meta.main) await startServer();
