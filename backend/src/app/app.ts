import Fastify from "fastify";
import {
  blueprintRoutes,
  blueprintSchemaV1,
  blueprintService,
  sqliteBlueprintRepository,
} from "../modules/blueprints/index.ts";
import {
  chooseNativeDirectory,
  resolveDirectory,
  sqliteWorkspaceRepository,
  workspaceRoutes,
  workspaceSchemaV2,
  workspaceService,
} from "../modules/workspaces/index.ts";
import { openDatabase } from "../shared/sqlite/index.ts";

export function buildApp(
  databasePath = ":memory:",
  chooseDirectory = chooseNativeDirectory,
) {
  const app = Fastify();
  const database = openDatabase(databasePath, [
    blueprintSchemaV1,
    workspaceSchemaV2,
  ]);
  try {
    const blueprints = blueprintService(sqliteBlueprintRepository(database));
    const workspaces = workspaceService(
      sqliteWorkspaceRepository(database),
      resolveDirectory,
    );
    app.get("/api/health", () => ({ status: "ok" }));
    const registeredApp = app
      .register(
        (scope, options, done) => {
          blueprintRoutes(scope, options.blueprints);
          done();
        },
        { blueprints },
      )
      .register(
        (scope, options, done) => {
          workspaceRoutes(
            scope,
            options.workspaces,
            chooseDirectory,
            resolveDirectory,
          );
          done();
        },
        { workspaces },
      );
    app.addHook("onClose", () => Promise.resolve(database.close()));
    return registeredApp;
  } catch (error) {
    database.close();
    throw error;
  }
}
