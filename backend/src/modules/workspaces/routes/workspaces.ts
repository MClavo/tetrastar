import type { FastifyInstance } from "fastify";
import {
  fields,
  InvalidBody,
  protectLocalApi,
  requestFailure,
  revision,
} from "../../../shared/http/index.ts";
import {
  DirectoryError,
  DuplicateDirectory,
  MissingWorkspace,
  RevisionConflict,
  type workspaceService,
} from "../application/workspaces.ts";

function name(value: unknown) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    !value.isWellFormed() ||
    value.includes("\0")
  )
    throw new InvalidBody("Expected a nonblank workspace name.");
  return value;
}

function path(value: unknown) {
  if (typeof value !== "string")
    throw new InvalidBody("Expected a rootPath string.");
  return value;
}

export function workspaceRoutes(
  app: FastifyInstance,
  service: ReturnType<typeof workspaceService>,
  chooseDirectory: () => Promise<string | null>,
  resolveDirectory: (path: string) => Promise<string>,
) {
  protectLocalApi(app);
  app.setErrorHandler((error, request, reply) => {
    function fail(statusCode: number, error: string, message: string) {
      return reply.code(statusCode).send({ statusCode, error, message });
    }
    if (error instanceof MissingWorkspace)
      return fail(404, "Not Found", "Workspace not found.");
    if (error instanceof RevisionConflict)
      return fail(
        409,
        "Conflict",
        "Workspace revision conflict. Reload the workspace.",
      );
    if (error instanceof DuplicateDirectory)
      return fail(409, "Conflict", "Directory already registered.");
    if (error instanceof DirectoryError) {
      const statusCode = error.code === "filesystem_error" ? 500 : 400;
      return reply.code(statusCode).send({
        statusCode,
        error: statusCode === 500 ? "Internal Server Error" : "Bad Request",
        code: error.code,
        message: error.message,
      });
    }
    return requestFailure(error, request, reply, "Workspace");
  });

  const base = "/api/workspaces";
  type Item = { Params: { id: string } };
  const keys = ["name", "rootPath"];
  app.get(base, () => service.list());
  let choosing = false;
  app.post(base + "/choose-directory", async (request, reply) => {
    fields(request.body, []);
    if (choosing)
      return reply.code(409).send({ code: "directory_picker_busy" });
    choosing = true;
    try {
      const selected = await chooseDirectory().catch((error: unknown) => {
        request.log.warn(
          { err: error },
          "Could not open native folder chooser",
        );
        return undefined;
      });
      if (selected === undefined)
        return reply.code(503).send({ code: "directory_picker_unavailable" });
      const rootPath =
        selected === null ? null : await resolveDirectory(selected);
      return reply.header("Cache-Control", "no-store").send({ rootPath });
    } finally {
      choosing = false;
    }
  });
  app.post(base, async (request, reply) => {
    const body = fields(request.body, keys);
    const result = await service.create(name(body.name), path(body.rootPath));
    return reply
      .code(201)
      .header("Location", base + "/" + result.id)
      .send(result);
  });
  app.get<Item>(base + "/:id", (request) => service.get(request.params.id));
  app.get<Item>(base + "/:id/status", (request) =>
    service.status(request.params.id),
  );
  app.put<Item>(base + "/:id", (request) => {
    const body = fields(request.body, [...keys, "expectedRevision"]);
    return service.update(
      request.params.id,
      revision(body),
      name(body.name),
      body.rootPath === undefined ? undefined : path(body.rootPath),
    );
  });
  app.delete<Item>(base + "/:id", (request, reply) => {
    service.delete(
      request.params.id,
      revision(fields(request.body, ["expectedRevision"])),
    );
    return reply.code(204).send();
  });
}
