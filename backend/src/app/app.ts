import Fastify from "fastify";
import {
  blueprintRoutes,
  blueprintSchemaV1,
  blueprintService,
  sqliteBlueprintRepository,
} from "../modules/blueprints/index.ts";
import { codexService } from "../modules/codex/index.ts";
import {
  executionRoutes,
  executionService,
  nodeExecutors,
} from "../modules/execution/index.ts";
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
    const execution = executionService(
      workspaces.resolveExecutionContext,
      nodeExecutors((id, options) => codex.open(id, options)),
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
      )
      .register((...[scope, , done]) => {
        executionRoutes(scope, blueprints, execution);
        done();
      });
    let executionShutdown: Promise<PromiseSettledResult<void>[]> | undefined;
    app.addHook("preClose", () => {
      executionShutdown = Promise.allSettled([
        execution.close(),
        codex.close(),
      ]);
    });
    app.addHook("onClose", async () => {
      const results = await executionShutdown;
      database.close();
      for (const result of results ?? []) {
        if (result.status === "rejected") throw result.reason;
      }
    });
    return Object.assign(registeredApp, { codex, execution });
  } catch (error) {
    database.close();
    throw error;
  }
}
