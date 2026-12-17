import Fastify from "fastify";
import {
  blueprintRoutes,
  blueprintSchemaV1,
  blueprintService,
  sqliteBlueprintRepository,
} from "../modules/blueprints/index.ts";
import { openDatabase } from "../shared/sqlite/index.ts";

export function buildApp(databasePath = ":memory:") {
  const app = Fastify();
  const database = openDatabase(databasePath, [blueprintSchemaV1]);
  try {
    const service = blueprintService(sqliteBlueprintRepository(database));
    app.get("/api/health", () => ({ status: "ok" }));
    const registeredApp = app.register(
      (scope, options, done) => {
        blueprintRoutes(scope, options.service);
        done();
      },
      { service },
    );
    app.addHook("onClose", () => Promise.resolve(database.close()));
    return registeredApp;
  } catch (error) {
    database.close();
    throw error;
  }
}
