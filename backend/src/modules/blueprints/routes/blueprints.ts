import type { FastifyInstance } from "fastify";
import { parseDefinition, schemaVersion } from "@tetrastar/blueprints";
import {
  InvalidDraft,
  MissingBlueprint,
  RevisionConflict,
  UnsupportedVersion,
  type blueprintService,
  type Draft,
} from "../application/blueprints.ts";

function fields(body: unknown, allowed: string[]): Record<string, unknown> {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowed.includes(key))
  )
    throw new InvalidDraft(
      "Expected a JSON object with only the documented fields.",
    );
  return Object.fromEntries(Object.entries(body));
}

function revision(body: Record<string, unknown>) {
  const value = body.expectedRevision;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new InvalidDraft("Expected a nonnegative integer expectedRevision.");
  return value;
}

function draft(body: Record<string, unknown>): Draft {
  if (body.schemaVersion !== schemaVersion) throw new UnsupportedVersion();
  const name = body.name;
  if (typeof name !== "string" || !name.isWellFormed() || name.includes("\0"))
    throw new InvalidDraft("Expected a valid text name.");
  try {
    return { name, definition: parseDefinition(body.definition) };
  } catch {
    throw new InvalidDraft("Invalid blueprint definition.");
  }
}

export function blueprintRoutes(
  app: FastifyInstance,
  service: ReturnType<typeof blueprintService>,
) {
  app.setErrorHandler((error, request, reply) => {
    function fail(statusCode: number, error: string, message: string) {
      return reply.code(statusCode).send({ statusCode, error, message });
    }
    if (error instanceof InvalidDraft)
      return fail(400, "Bad Request", error.message);
    if (error instanceof UnsupportedVersion)
      return fail(
        422,
        "Unprocessable Entity",
        "Unsupported blueprint schema version.",
      );
    if (error instanceof RevisionConflict)
      return fail(
        409,
        "Conflict",
        "Blueprint revision conflict. Reload the document.",
      );
    if (error instanceof MissingBlueprint)
      return fail(404, "Not Found", "Blueprint not found.");
    if (error instanceof Error && "statusCode" in error) {
      if (error.statusCode === 413)
        return fail(413, "Payload Too Large", "Request body too large.");
      if (error.statusCode === 415)
        return fail(
          415,
          "Unsupported Media Type",
          "Expected application/json.",
        );
      if (error.statusCode === 400)
        return fail(400, "Bad Request", "Invalid request body.");
    }
    request.log.error({ err: error }, "Blueprint storage operation failed");
    return fail(
      500,
      "Internal Server Error",
      "Blueprint storage operation failed.",
    );
  });

  app.addHook("onRequest", async (request, reply) => {
    const { host, origin } = request.headers;
    if (
      !host ||
      !/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(host) ||
      (origin !== undefined && origin !== "http://" + host) ||
      request.headers["sec-fetch-site"] === "cross-site"
    )
      return reply.code(403).send({
        statusCode: 403,
        error: "Forbidden",
        message: "Local same-origin requests only.",
      });
    if (
      ["POST", "PUT", "DELETE"].includes(request.method) &&
      !/^application\/json(?:\s*;|$)/i.test(
        request.headers["content-type"] ?? "",
      )
    )
      return reply.code(415).send({
        statusCode: 415,
        error: "Unsupported Media Type",
        message: "Expected application/json.",
      });
  });

  const base = "/api/blueprints";
  type Item = { Params: { id: string } };
  const keys = ["schemaVersion", "name", "definition"];
  app.get(base, (...[, reply]) => {
    const { items, unavailable } = service.list();
    const response = unavailable
      ? reply.header("Tetrastar-Unavailable-Blueprints", String(unavailable))
      : reply;
    return response.send(items);
  });
  app.post(base, (request, reply) => {
    const result = service.create(draft(fields(request.body, keys)));
    return reply
      .code(201)
      .header("Location", base + "/" + result.id)
      .send(result);
  });
  app.get<Item>(base + "/:id", (request) => service.get(request.params.id));
  app.put<Item>(base + "/:id", (request) => {
    const body = fields(request.body, [...keys, "expectedRevision"]);
    return service.update(request.params.id, revision(body), draft(body));
  });
  app.delete<Item>(base + "/:id", (request, reply) => {
    service.delete(
      request.params.id,
      revision(fields(request.body, ["expectedRevision"])),
    );
    return reply.code(204).send();
  });
}
