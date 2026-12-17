import {
  fields,
  revision,
  requestFailure,
  protectLocalApi,
} from "../../../shared/http/index.ts";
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
  protectLocalApi(app);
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
    return requestFailure(error, request, reply, "Blueprint");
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
