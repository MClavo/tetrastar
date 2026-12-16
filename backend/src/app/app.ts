import Fastify from "fastify";
import {
  blueprintRoutes,
  blueprintService,
  openBlueprintDatabase,
} from "../modules/blueprints/index.ts";

export function buildApp(databasePath = ":memory:") {
  const app = Fastify();
  const database = openBlueprintDatabase(databasePath);
  app.addHook("onClose", () => Promise.resolve(database.close()));
  const service = blueprintService(database.repository);
  app.get("/api/health", () => ({ status: "ok" }));
  return app.register(
    (scope, options, done) => {
      blueprintRoutes(scope, options.service);
      done();
    },
    { service },
  );
}
