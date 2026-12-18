import {
  access,
  mkdtemp,
  realpath,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNode, schemaVersion } from "@tetrastar/blueprints";
import { afterEach, assert, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { buildApp } from "../src/app/app.ts";

let directory: string;
let app: ReturnType<typeof buildApp>;
const identity = z.object({ id: z.uuid(), revision: z.number() });
const accepted = z.object({ id: z.uuid() });

beforeEach(async () => {
  directory = await realpath(
    await mkdtemp(join(tmpdir(), "tetrastar-execution-api-")),
  );
  app = buildApp(":memory:", undefined, {
    executable: process.execPath,
    args: [join(import.meta.dirname, "codex-server.ts"), "execution-gated"],
  });
});

afterEach(async () => {
  try {
    await app.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

function draft(...prompts: string[]) {
  const input = {
    ...createNode("input", "Input", 1),
    variables: [
      {
        name: "task",
        description: "",
        required: true,
        defaultValue: "default",
      },
    ],
  };
  const output = {
    ...createNode("output", "Output", 1),
    template:
      prompts.length === 0
        ? "Final {{input_1.task}}"
        : "Final {{codex_1.output}}",
  };
  const nodes = [
    input,
    ...prompts.map((prompt, index) => ({
      ...createNode(
        index === 0 ? "codex" : "codex-" + (index + 1),
        "Codex",
        index + 1,
      ),
      prompt,
    })),
    output,
  ];
  return {
    name: "Execution blueprint",
    schemaVersion,
    definition: {
      nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
      positions: Object.fromEntries(
        nodes.map(({ id }) => [id, { x: 0, y: 0 }]),
      ),
      issued: { Input: 1, Output: 1, Codex: Math.max(1, prompts.length) },
      links: nodes.slice(1).map(({ id }, index) => ({
        id: "link-" + id,
        source: nodes[index]?.id,
        target: id,
      })),
    },
  };
}

async function setup(document = draft()) {
  const saved = await app.inject({
    method: "POST",
    url: "/api/blueprints",
    payload: document,
  });
  expect(saved.statusCode).toBe(201);
  const blueprint = identity.parse(saved.json());
  const workspace = identity.parse(
    (
      await app.inject({
        method: "POST",
        url: "/api/workspaces",
        payload: { name: "Test", rootPath: directory },
      })
    ).json(),
  );
  return {
    blueprintId: blueprint.id,
    blueprintRevision: blueprint.revision,
    workspaceId: workspace.id,
    workspaceRevision: workspace.revision,
    inputs: {},
  };
}

async function start(payload: object) {
  return app.inject({ method: "POST", url: "/api/executions", payload });
}

async function state(id: string) {
  const response = await app.inject(`/api/executions/${id}`);
  expect(response.statusCode).toBe(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  return response.json<unknown>();
}

test("admits a pinned revision, reports progress, and publishes only final output", async () => {
  const request = await setup(draft("Echo {{input_1.task}}"));
  const response = await start({ ...request, inputs: { task: "  sample  " } });
  expect(response.statusCode).toBe(202);
  const { id } = accepted.parse(response.json());
  expect(response.headers.location).toBe("/api/executions/" + id);
  expect(await state(id)).toMatchObject({
    blueprint: { id: request.blueprintId, revision: 1 },
    workspace: { id: request.workspaceId, revision: 1 },
    status: "running",
  });
  await expect
    .poll(() => state(id))
    .toMatchObject({
      nodes: [
        { status: "completed" },
        { status: "running" },
        { status: "pending" },
      ],
    });
  const busy = await start(request);
  expect(busy.statusCode).toBe(409);
  expect(busy.json()).toMatchObject({ code: "execution_busy" });
  const modified = await app.inject({
    method: "PUT",
    url: "/api/blueprints/" + request.blueprintId,
    payload: { ...draft(), expectedRevision: 1 },
  });
  expect(modified.statusCode).toBe(200);
  await writeFile(join(directory, "release-execution"), "");
  await expect
    .poll(() => state(id))
    .toMatchObject({
      status: "completed",
      output: "Final Echo   sample  ",
      nodes: [
        { status: "completed" },
        { status: "completed" },
        { status: "completed" },
      ],
    });
  const snapshot = await state(id);
  expect(snapshot).not.toHaveProperty("workspace.workingDirectory");
  expect(snapshot).not.toHaveProperty("nodes.1.output");
  expect(snapshot).not.toHaveProperty("inputs");
});

test("runs a saved blueprint with prototype-sensitive input names", async () => {
  const document = draft();
  const names = ["__proto__", "constructor"];
  document.definition.nodes.input = {
    ...createNode("input", "Input", 1),
    variables: names.map((name) => ({
      name,
      description: "",
      required: false,
      defaultValue: "default",
    })),
  };
  document.definition.nodes.output = {
    ...createNode("output", "Output", 1),
    template: "{{input_1.__proto__}} {{input_1.constructor}}",
  };
  const request = await setup(document);
  const inputs = [
    { name: "__proto__", value: "first" },
    { name: "constructor", value: "second" },
  ];
  const duplicate = await start({ ...request, inputs: [...inputs, inputs[0]] });
  expect(duplicate.statusCode).toBe(400);
  expect(duplicate.json()).toMatchObject({ code: "invalid_request" });

  const poisoned = await start({
    ...request,
    inputs: { ["__proto__"]: "first" },
  });
  expect(poisoned.statusCode).toBe(400);
  expect(poisoned.json()).toMatchObject({ code: "invalid_request" });

  const response = await start({ ...request, inputs });
  expect(response.statusCode).toBe(202);
  const { id } = accepted.parse(response.json());
  await expect
    .poll(() => state(id))
    .toMatchObject({
      status: "completed",
      output: "first second",
    });
});

test("returns typed validation, local protection, revision and lookup errors", async () => {
  const request = await setup();
  const base = "/api/executions";
  const missing = "00000000-0000-4000-8000-000000000001";
  function error(
    response: Awaited<ReturnType<typeof start>>,
    statusCode: number,
    code: string,
  ) {
    expect(response.statusCode).toBe(statusCode);
    expect(response.json()).toMatchObject({
      statusCode,
      code,
    });
  }
  error(await start({ ...request, definition: {} }), 400, "invalid_request");
  error(
    await start({ ...request, workspaceRevision: 0 }),
    400,
    "invalid_request",
  );
  error(await start({ ...request, inputs: undefined }), 400, "invalid_request");
  error(
    await start({ ...request, inputs: { task: 1 } }),
    422,
    "invalid_inputs",
  );
  const blank = await start({ ...request, inputs: { task: " " } });
  error(blank, 422, "invalid_inputs");
  expect(blank.json()).toMatchObject({
    issues: [{ code: "blank_required", variable: "task" }],
  });
  error(
    await start({ ...request, blueprintRevision: 2 }),
    409,
    "blueprint_changed",
  );
  error(
    await start({ ...request, workspaceRevision: 2 }),
    409,
    "workspace_changed",
  );
  error(
    await start({ ...request, blueprintId: missing }),
    404,
    "blueprint_missing",
  );
  error(
    await start({ ...request, workspaceId: missing }),
    404,
    "workspace_missing",
  );
  error(await app.inject(base + "/bad"), 400, "invalid_request");
  error(await app.inject(base + "/" + missing), 404, "execution_missing");
  error(
    await app.inject({
      url: base + "/" + missing,
      headers: { origin: "http://example.test" },
    }),
    403,
    "forbidden",
  );
  error(
    await app.inject({ method: "POST", url: base, payload: "text" }),
    415,
    "unsupported_media_type",
  );
  await rmdir(directory);
  error(await start(request), 422, "workspace_unavailable");
  const doc = draft();
  doc.definition.links = [];
  const updated = await app.inject({
    method: "PUT",
    url: "/api/blueprints/" + request.blueprintId,
    payload: { ...doc, expectedRevision: 1 },
  });
  expect(updated.statusCode).toBe(200);
  error(await start({ ...request, blueprintRevision: 2 }), 422, "not_ready");
});

test("reports a Codex failure and skips downstream work", async () => {
  const request = await setup(draft("fail"));
  const { id } = accepted.parse((await start(request)).json());
  await expect
    .poll(() => state(id))
    .toMatchObject({
      status: "failed",
      failure: { code: "node_failed", nodeId: "codex", reason: "codex" },
      nodes: [
        { status: "completed" },
        { status: "failed" },
        { status: "skipped" },
      ],
    });
});

test("cancels execution before draining an outstanding HTTP request", async () => {
  const requestEntered = Promise.withResolvers<void>();
  const releaseRequest = Promise.withResolvers<void>();
  app.addHook("preHandler", async (request) => {
    if (request.method === "GET" && request.url === "/api/workspaces") {
      requestEntered.resolve();
      await releaseRequest.promise;
    }
  });
  const request = await setup(draft("First turn", "Second turn"));
  const { id } = accepted.parse((await start(request)).json());
  await expect
    .poll(() =>
      access(join(directory, "execution-turn")).then(
        () => true,
        () => app.execution.get(id),
      ),
    )
    .toBe(true);

  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const response = fetch(address + "/api/workspaces", {
    headers: { connection: "close" },
    signal: AbortSignal.timeout(4000),
  });
  let closing: Promise<void> | undefined;
  try {
    await Promise.race([
      requestEntered.promise,
      response.then(({ status }) => {
        throw new Error(
          "Workspace request finished before its gate: " + status,
        );
      }),
    ]);
    closing = app.close();
    await expect
      .poll(() => app.execution.get(id))
      .toMatchObject({
        status: "cancelled",
        nodes: [
          { status: "completed" },
          { status: "cancelled" },
          { status: "skipped" },
          { status: "skipped" },
        ],
      });
    expect(
      await app.execution.start({
        ...request,
        definition: draft().definition,
      }),
    ).toMatchObject({ ok: false, failure: { code: "execution_closed" } });
  } finally {
    releaseRequest.resolve();
    await closing;
  }
  const drained = await response;
  expect(drained.status).toBe(200);
  expect(await drained.json()).toMatchObject([{ id: request.workspaceId }]);
});

test("keeps retained execution snapshots immutable across service and HTTP reads", async () => {
  const request = await setup();
  const { id } = accepted.parse((await start(request)).json());
  await expect.poll(() => app.execution.current()).toBeUndefined();

  const snapshot = app.execution.get(id);
  const firstNode = snapshot?.nodes[0];
  assert(snapshot && firstNode);
  const baseline = await state(id);
  expect(baseline).toMatchObject({
    status: "completed",
    nodes: [{ status: "completed" }, { status: "completed" }],
  });

  const changed = Reflect.set(firstNode, "status", "failed");
  expect(await state(id)).toEqual(baseline);
  expect(changed).toBe(false);
  expect(Object.isFrozen(snapshot)).toBe(true);
  expect(Object.isFrozen(snapshot.blueprint)).toBe(true);
  expect(Object.isFrozen(snapshot.workspace)).toBe(true);
  expect(Object.isFrozen(snapshot.nodes)).toBe(true);
  expect(snapshot.nodes.every(Object.isFrozen)).toBe(true);
});

test("retains twenty completed executions and isolates app instances", async () => {
  const request = await setup();
  const ids = [];
  for (let index = 0; index < 21; index++) {
    const { id } = accepted.parse((await start(request)).json());
    ids.push(id);
    await expect
      .poll(() => state(id))
      .toMatchObject({
        status: "completed",
        output: "Final default",
      });
  }
  expect((await app.inject("/api/executions/" + ids[0])).statusCode).toBe(404);
  expect((await app.inject("/api/executions/" + ids[1])).statusCode).toBe(200);
  const other = buildApp();
  try {
    expect((await other.inject("/api/executions/" + ids[20])).statusCode).toBe(
      404,
    );
  } finally {
    await other.close();
  }
});
