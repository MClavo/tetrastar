import { STATUS_CODES } from "node:http";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import {
  MissingBlueprint,
  UnsupportedVersion,
  type blueprintService,
} from "../../blueprints/index.ts";
import { protectLocalApi } from "../../../shared/http/index.ts";
import type { executionService } from "../application/service.ts";
import type { AdmissionFailure } from "../domain/runtime.ts";

const base = "/api/executions";
const id = z.uuid();
const revision = z.number().int().positive();
const body = z.strictObject({
  blueprintId: id,
  blueprintRevision: revision,
  workspaceId: id,
  workspaceRevision: revision,
  inputs: z.unknown(),
});
const inputEntries = z.array(
  z.strictObject({ name: z.string(), value: z.string() }),
);

const failures = {
  invalid_request: [400, "Invalid execution request."],
  invalid_definition: [422, "Invalid saved blueprint definition."],
  not_ready: [422, "The blueprint is not ready to run."],
  invalid_inputs: [422, "Check the execution inputs."],
  workspace_missing: [404, "Workspace not found."],
  workspace_changed: [409, "Workspace changed. Refresh and select it again."],
  workspace_unavailable: [422, "The workspace directory is unavailable."],
  execution_busy: [
    409,
    "An execution is already active. Wait for it to finish.",
  ],
  execution_closed: [503, "The execution service is shutting down."],
  internal_error: [500, "Could not start the execution."],
} as const satisfies Record<
  AdmissionFailure["code"],
  readonly [number, string]
>;

function fail(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  issues?: readonly unknown[],
) {
  return reply.code(statusCode).send({
    statusCode,
    error: STATUS_CODES[statusCode],
    code,
    message,
    ...(issues && { issues }),
  });
}

export function executionRoutes(
  app: FastifyInstance,
  blueprints: Pick<ReturnType<typeof blueprintService>, "get">,
  execution: ReturnType<typeof executionService>,
) {
  protectLocalApi(app, true);
  app.addHook("onRequest", (...[, reply, done]) => {
    reply.raw.setHeader("Cache-Control", "no-store");
    done();
  });
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof MissingBlueprint)
      return fail(reply, 404, "blueprint_missing", "Blueprint not found.");
    if (error instanceof UnsupportedVersion)
      return fail(
        reply,
        422,
        "unsupported_version",
        "Unsupported blueprint schema version.",
      );
    if (error instanceof z.ZodError)
      return fail(
        reply,
        422,
        "invalid_definition",
        "Invalid saved blueprint definition.",
      );
    const status =
      error instanceof Error && "statusCode" in error
        ? error.statusCode
        : undefined;
    if (status === 413)
      return fail(reply, 413, "body_too_large", "Request body too large.");
    if (status === 415)
      return fail(
        reply,
        415,
        "unsupported_media_type",
        "Expected application/json.",
      );
    if (status === 400)
      return fail(reply, 400, "invalid_request", "Invalid execution request.");
    request.log.error("Execution API operation failed");
    return fail(
      reply,
      500,
      "internal_error",
      "Execution API operation failed.",
    );
  });

  app.post(base, async (request, reply) => {
    const parsed = body.safeParse(request.body);
    if (!parsed.success || !Object.hasOwn(parsed.data, "inputs"))
      return fail(
        reply,
        400,
        "invalid_request",
        "Expected blueprint and workspace IDs and revisions, and inputs.",
      );
    const {
      blueprintId,
      blueprintRevision,
      workspaceId,
      workspaceRevision,
      inputs,
    } = parsed.data;
    let runtimeInputs = inputs;
    if (Array.isArray(inputs)) {
      const entries = inputEntries.safeParse(inputs);
      if (!entries.success)
        return fail(
          reply,
          400,
          "invalid_request",
          "Expected named input values.",
        );
      const values = new Map(
        entries.data.map(({ name, value }) => [name, value]),
      );
      if (values.size !== entries.data.length)
        return fail(
          reply,
          400,
          "invalid_request",
          "Input names must be unique.",
        );
      runtimeInputs = Object.fromEntries(values);
    }
    const { definition, revision, id } = blueprints.get(blueprintId);
    if (revision !== blueprintRevision)
      return fail(
        reply,
        409,
        "blueprint_changed",
        "Blueprint changed. Reopen it before running.",
      );
    const result = await execution.start({
      definition,
      blueprint: { id, revision },
      workspaceId,
      workspaceRevision,
      inputs: runtimeInputs,
    });
    if (!result.ok) {
      const { failure } = result;
      const [status, message] = failures[failure.code];
      return fail(
        reply,
        status,
        failure.code,
        message,
        "issues" in failure ? failure.issues : undefined,
      );
    }
    return reply
      .code(202)
      .header("Location", base + "/" + result.id)
      .send({ id: result.id });
  });

  app.get<{ Params: { id: string } }>(base + "/:id", (request, reply) => {
    const parsed = id.safeParse(request.params.id);
    if (!parsed.success)
      return fail(reply, 400, "invalid_request", "Expected an execution ID.");
    return (
      execution.get(parsed.data) ??
      fail(reply, 404, "execution_missing", "Execution is no longer available.")
    );
  });
}
