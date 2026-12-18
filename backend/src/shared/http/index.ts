import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

export class InvalidBody extends Error {}

export function fields(
  body: unknown,
  allowed: string[],
): Record<string, unknown> {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowed.includes(key))
  )
    throw new InvalidBody(
      "Expected a JSON object with only the documented fields.",
    );
  return Object.fromEntries(Object.entries(body));
}

export function revision(body: Record<string, unknown>) {
  const value = body.expectedRevision;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new InvalidBody("Expected a nonnegative integer expectedRevision.");
  return value;
}

export function requestFailure(
  error: unknown,
  request: FastifyRequest,
  reply: FastifyReply,
  resource: string,
) {
  function fail(statusCode: number, error: string, message: string) {
    return reply.code(statusCode).send({ statusCode, error, message });
  }
  if (error instanceof InvalidBody)
    return fail(400, "Bad Request", error.message);
  if (error instanceof Error && "statusCode" in error) {
    if (error.statusCode === 413)
      return fail(413, "Payload Too Large", "Request body too large.");
    if (error.statusCode === 415)
      return fail(415, "Unsupported Media Type", "Expected application/json.");
    if (error.statusCode === 400)
      return fail(400, "Bad Request", "Invalid request body.");
  }
  request.log.error({ err: error }, resource + " storage operation failed");
  return fail(
    500,
    "Internal Server Error",
    resource + " storage operation failed.",
  );
}

export function protectLocalApi(app: FastifyInstance, typed = false) {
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
        ...(typed ? { code: "forbidden" } : {}),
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
        ...(typed ? { code: "unsupported_media_type" } : {}),
        error: "Unsupported Media Type",
        message: "Expected application/json.",
      });
  });
}
