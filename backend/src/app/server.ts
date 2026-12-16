import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import { buildApp } from "./app.ts";

const app = buildApp();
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
