import Fastify from "fastify";
import {
  blueprintRoutes,
  blueprintSchemaV1,
  blueprintService,
  sqliteBlueprintRepository,
} from "../modules/blueprints/index.ts";
import { codexService } from "../modules/codex/index.ts";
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
  codexOptions?: Parameters<typeof codexService>[1],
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
    const codex = codexService(
      workspaces.resolveExecutionContext,
      codexOptions,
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
    app.addHook("onClose", () => codex.close());
    return Object.assign(registeredApp, { codex });
  } catch (error) {
    database.close();
    throw error;
  }
}
