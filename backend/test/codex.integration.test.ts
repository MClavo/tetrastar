import { createNode } from "@tetrastar/blueprints";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { buildApp } from "../src/app/app.ts";
import type { ExecutionEvent } from "../src/modules/codex/index.ts";
import * as clients from "../src/modules/codex/infrastructure/client.ts";
import type { Workspace } from "../src/modules/workspaces/index.ts";

function simulated(mode = "normal") {
  return {
    executable: process.execPath,
    args: [join(import.meta.dirname, "codex-server.ts"), mode],
  };
}
let directory: string;
let app: ReturnType<typeof buildApp>;
beforeEach(() => {
  directory = realpathSync.native(
    mkdtempSync(join(tmpdir(), "tetrastar-codex-")),
  );
});
afterEach(async () => {
  await app?.close();
  rmSync(directory, { recursive: true, force: true });
});

async function register(mode = "normal") {
  app = buildApp(":memory:", undefined, simulated(mode));
  const created = await app.inject({
    method: "POST",
    url: "/api/workspaces",
    payload: { name: "Project", rootPath: directory },
  });
  expect(created.statusCode).toBe(201);
  return created.json<Workspace>().id;
}

test("routes early and interleaved notifications once and resumes explicitly", async () => {
  const workspaceId = await register("readonly");
  expect(await app.codex.availability()).toEqual({ available: true });
  const session = await app.codex.open(workspaceId, { readOnly: true });
  const events: ExecutionEvent[] = [];
  const result = await session.run("stream", (event) => events.push(event));
  expect(result).toEqual({
    threadId: "thread-1",
    turnId: "turn-1",
    status: "completed",
    output: "olé",
    workspace: {
      workspaceId,
      workspaceRevision: 1,
      workingDirectory: directory,
    },
  });
  expect(events.map((event) => event.type)).toEqual([
    "started",
    "text",
    "command",
    "tool",
    "files",
    "message",
    "usage",
    "finished",
  ]);
  expect(
    events.every(
      (event) =>
        event.threadId === result.threadId && event.turnId === result.turnId,
    ),
  ).toBe(true);
  expect(events[1]).toMatchObject({ delta: "olé" });
  expect(events[4]).toMatchObject({ paths: ["a"] });
  expect(events[6]).toMatchObject({ totalTokens: 5 });
  await session.close();
  const resumed = await app.codex.open(workspaceId, {
    resume: session.reference,
    readOnly: true,
  });
  expect(await resumed.run("terminal only")).toMatchObject({
    status: "completed",
    output: "terminal only",
  });
});

test("rejects missing workspaces, stale references and changed directories", async () => {
  const id = await register();
  await expect(app.codex.open("missing")).rejects.toMatchObject({
    code: "workspace",
  });
  const session = await app.codex.open(id);
  await expect(
    app.codex.open(id, {
      resume: {
        ...session.reference,
        workspace: { ...session.reference.workspace, workspaceId: "different" },
      },
    }),
  ).rejects.toMatchObject({ code: "workspace" });
  const changed = await app.inject({
    method: "PUT",
    url: "/api/workspaces/" + id,
    payload: { name: "Renamed", expectedRevision: 1 },
  });
  expect(changed.statusCode).toBe(200);
  await expect(session.run("forbidden")).rejects.toMatchObject({
    code: "workspace",
  });
  await expect(
    app.codex.open(id, { resume: session.reference }),
  ).rejects.toMatchObject({ code: "workspace" });
  rmSync(directory, { recursive: true });
  await expect(app.codex.open(id)).rejects.toMatchObject({
    code: "workspace",
  });
});

test("checks stored cwd before resuming a thread", async () => {
  const id = await register("moved");
  const session = await app.codex.open(id);
  await session.close();
  await expect(
    app.codex.open(id, { resume: session.reference }),
  ).rejects.toMatchObject({ code: "workspace" });
});

test("refuses unrestricted sandbox settings", async () => {
  const id = await register("unsafe");
  await expect(app.codex.open(id)).rejects.toMatchObject({
    code: "permissions",
  });
});

test.each([
  ["bad-init", "initialization"],
  ["signed-out", "authentication"],
])("reports %s without affecting editing", async (mode, code) => {
  await register(mode);
  expect(await app.codex.availability()).toMatchObject({
    available: false,
    error: { code },
  });
  expect((await app.inject({ url: "/api/blueprints" })).statusCode).toBe(200);
});

test("reports a missing executable", async () => {
  app = buildApp(":memory:", undefined, {
    executable: join(directory, "absent"),
  });
  expect(await app.codex.availability()).toMatchObject({
    available: false,
    error: { code: "missing" },
  });
});

test("interrupt waits for the matching terminal event and shutdown settles active turns", async () => {
  const id = await register();
  const session = await app.codex.open(id);
  const pending = session.run("wait");
  await expect(session.run("second")).rejects.toMatchObject({ code: "busy" });
  await session.interrupt();
  expect(await pending).toMatchObject({
    status: "interrupted",
    turnId: "turn-1",
  });
  const started = Promise.withResolvers<void>();
  const next = session.run("wait", (event) => {
    if (event.type === "started") started.resolve();
  });
  await started.promise;
  await app.close();
  expect(await next).toMatchObject({
    status: "failed",
    turnId: "turn-2",
    error: { code: "closed" },
  });
});

test.each([
  ["fail", "execution"],
  ["exit", "exited"],
  ["malformed", "protocol"],
  ["invalid", "protocol"],
  ["approval", "interaction"],
  ["unknown", "interaction"],
])("settles %s safely", async (prompt, code) => {
  const id = await register();
  const session = await app.codex.open(id);
  const events: ExecutionEvent[] = [];
  const result = await session.run(prompt, (event) => events.push(event));
  expect(result).toMatchObject({ status: "failed", error: { code } });
  expect(events.map((e) => e.type)).toEqual(["started", "finished"]);
  expect(JSON.stringify(result)).not.toContain("private");
  await session.close();
  if (code === "interaction") {
    expect(
      JSON.parse(readFileSync(join(directory, "response.json"), "utf8")),
    ).toMatchObject(
      prompt === "approval"
        ? { id: 99, result: { decision: "cancel" } }
        : { id: 100, error: { code: -32601 } },
    );
  }
});

test("correlates concurrent requests, sanitizes errors and rejects pending work on close", async ({
  onTestFinished,
}) => {
  const client = clients.startClient(directory, simulated());
  onTestFinished(() => client.close());
  await client.initialize();
  const notices: string[] = [];
  client.listen(
    (method) => notices.push(method),
    () => {},
  );
  expect(
    await Promise.all([
      client.request("first", {}),
      client.request("second", {}),
    ]),
  ).toEqual([1, 2]);
  expect(notices).toEqual(["notice"]);
  await expect(client.request("reject", {})).rejects.toMatchObject({
    code: "request",
    requestCode: -32602,
    message: "Codex rejected the request.",
  });
  const pending = expect(client.request("hang", {})).rejects.toMatchObject({
    code: "closed",
  });
  await client.close();
  await pending;
});

test("request deadline forcibly terminates a ready process that survives EOF", async ({
  onTestFinished,
}) => {
  const client = clients.startClient(directory, {
    ...simulated("linger"),
    timeoutMs: 1000,
  });
  onTestFinished(() => client.close());
  await client.initialize();
  const timedOut = expect(client.request("hang", {})).rejects.toMatchObject({
    code: "timeout",
  });
  const pid = await vi.waitFor(() =>
    Number(readFileSync(join(directory, "ready.pid"), "utf8")),
  );
  await timedOut;
  await client.closed;
  await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(/ESRCH/));
});

test.skipIf(process.platform === "win32")(
  "closes when an exited launcher leaves its stdout open in a descendant",
  async ({ onTestFinished }) => {
    const client = clients.startClient(directory, simulated("launcher"));
    onTestFinished(() => client.close());
    const ready = Promise.withResolvers<void>();
    client.listen(
      (method) => {
        if (method === "launcher/ready") ready.resolve();
      },
      () => {},
    );
    await ready.promise;
    // The launcher exits itself. The descendant would hold stdout for 10 seconds.
    await client.closed;
    await expect(client.request("first", {})).rejects.toMatchObject({
      code: "exited",
    });
  },
);

test("an interrupt acknowledgement alone cannot finish a turn", async () => {
  const id = await register("stalled");
  const session = await app.codex.open(id);
  const started = Promise.withResolvers<void>();
  const result = session.run("wait", () => started.resolve());
  await started.promise;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    await session.interrupt();
    vi.advanceTimersByTime(30_000);
    expect(await result).toMatchObject({
      status: "failed",
      error: { code: "timeout" },
    });
  } finally {
    vi.useRealTimers();
  }
});

test.each([
  "automatic",
  "on-request",
  "extra-root",
  "extra-runtime-root",
  "network",
  "wrong-mode",
])("rejects incompatible effective permissions (%s)", async (mode) => {
  const id = await register(mode);
  await expect(
    app.codex.open(id, { readOnly: mode === "wrong-mode" }),
  ).rejects.toMatchObject({
    code: "permissions",
  });
});

test("supports a workspace-write sandbox confined to the registered workspace", async () => {
  const id = await register("workspace-write");
  const session = await app.codex.open(id);
  expect(await session.run("answer")).toMatchObject({
    status: "completed",
    output: "answer",
  });
});

test.each([
  { threadId: "thread-1" },
  { threadId: "", revision: 1 },
  { threadId: "thread-1", revision: 0 },
  { threadId: "thread-1", revision: "1" },
])("rejects malformed resume reference %j", async (input) => {
  const id = await register();
  const resume =
    "revision" in input
      ? {
          threadId: input.threadId,
          workspace: {
            workspaceId: id,
            workspaceRevision: input.revision,
            workingDirectory: directory,
          },
        }
      : input;
  const result: unknown = Reflect.apply(
    app.codex.open.bind(app.codex),
    undefined,
    [id, { resume }],
  );
  await expect(result).rejects.toMatchObject({ code: "workspace" });
});

test("does not interrupt a turn that finishes before its acknowledgement", async () => {
  const id = await register();
  const session = await app.codex.open(id);
  const result = session.run("early completion");
  await session.interrupt();
  expect(await result).toMatchObject({ status: "completed" });
  expect(await session.run("interrupt count")).toMatchObject({ output: "0" });
});

test("coalesces interrupts and tolerates a rejection after terminal completion", async () => {
  const id = await register("interrupt-race");
  const session = await app.codex.open(id);
  const result = session.run("wait");
  await Promise.all([session.interrupt(), session.interrupt()]);
  expect(await result).toMatchObject({ status: "completed" });
  expect(await session.run("interrupt count")).toMatchObject({ output: "1" });
});

test.each(["started", "text", "finished"])(
  "settles an observer exception during %s",
  async (at) => {
    const id = await register();
    const session = await app.codex.open(id);
    const events: string[] = [];
    const result = await session.run("stream", (event) => {
      events.push(event.type);
      if (event.type === at) throw new Error("observer exception");
    });
    expect(events.filter((type) => type === "finished")).toHaveLength(1);
    if (at === "finished") {
      expect(result).toMatchObject({ status: "completed", output: "olé" });
      expect(await session.run("still open")).toMatchObject({
        output: "still open",
      });
    } else {
      expect(result).toMatchObject({
        status: "failed",
        error: { code: "observer" },
      });
      await expect(session.run("closed")).rejects.toMatchObject({
        code: "observer",
      });
      await session.close();
    }
  },
);

function executionRequest(workspaceId: string, prompt: string) {
  return {
    workspaceId,
    workspaceRevision: 1,
    inputs: {},
    definition: {
      nodes: {
        in: createNode("in", "Input", 1),
        step: { ...createNode("step", "Codex", 1), prompt },
        out: {
          ...createNode("out", "Output", 1),
          template: "{{codex_1.output}}",
        },
      },
      positions: {
        in: { x: 0, y: 0 },
        step: { x: 0, y: 0 },
        out: { x: 0, y: 0 },
      },
      links: [
        { id: "l1", source: "in", target: "step" },
        { id: "l2", source: "step", target: "out" },
      ],
      issued: { Input: 1, Output: 1, Codex: 1 },
    },
  };
}

test("executes a blueprint through the composed workspace and Codex services", async () => {
  const id = await register();
  const run = await app.execution.start(executionRequest(id, "stream"));
  if (!run.ok) throw new Error(JSON.stringify(run.failure));
  expect(await run.completion).toMatchObject({
    status: "completed",
    output: "olé",
    workspace: {
      workspaceId: id,
      workspaceRevision: 1,
      workingDirectory: directory,
    },
  });
});

test.each([
  ["initialize", "directory"],
  ["initialize", "registration"],
  ["initialize", "revision"],
  ["thread/start", "directory"],
  ["thread/start", "registration"],
  ["thread/start", "revision"],
] as const)(
  "classifies a workspace failure after %s (%s) and closes the client",
  async (phase, change) => {
    const id = await register();
    const url = "/api/workspaces/" + id;
    async function changeWorkspace() {
      switch (change) {
        case "directory":
          rmSync(directory, { recursive: true });
          break;
        case "registration":
          expect(
            (
              await app.inject({
                method: "DELETE",
                url,
                payload: { expectedRevision: 1 },
              })
            ).statusCode,
          ).toBe(204);
          break;
        case "revision":
          expect(
            (
              await app.inject({
                method: "PUT",
                url,
                payload: { name: "Renamed", expectedRevision: 1 },
              })
            ).statusCode,
          ).toBe(200);
      }
    }

    let closed = false;
    const methods: string[] = [];
    const launch = clients.startClient;
    const spy = vi
      .spyOn(clients, "startClient")
      .mockImplementation((...args) => {
        const client = launch(...args);
        const initialize = client.initialize.bind(client);
        const request = client.request;
        client.initialize = async () => {
          await initialize();
          if (phase === "initialize") await changeWorkspace();
        };
        client.request = async (method, params) => {
          methods.push(method);
          const response = await request(method, params);
          if (method === phase) await changeWorkspace();
          return response;
        };
        client.closed
          .then(() => {
            closed = true;
          })
          .catch(console.error);
        return client;
      });
    try {
      const run = await app.execution.start(executionRequest(id, "forbidden"));
      if (!run.ok) throw new Error(JSON.stringify(run.failure));
      expect(await run.completion).toMatchObject({
        status: "failed",
        failure: {
          code: "node_failed",
          nodeId: "step",
          reason: "workspace",
          message: "The execution workspace is unavailable or has changed.",
        },
      });
      expect(methods).toEqual(
        phase === "initialize"
          ? ["account/read"]
          : ["account/read", "thread/start"],
      );
      expect(closed).toBe(true);
    } finally {
      spy.mockRestore();
    }
  },
);

test.each(["execution-handshake", "execution-turn"])(
  "app shutdown drains a workflow during %s",
  async (mode) => {
    const id = await register(mode);
    const run = await app.execution.start(executionRequest(id, "wait"));
    if (!run.ok) throw new Error(JSON.stringify(run.failure));
    const pid = await vi.waitFor(() =>
      Number(readFileSync(join(directory, mode), "utf8")),
    );
    await app.close();
    expect(await run.completion).toMatchObject({
      status: "cancelled",
      nodes: [
        { status: "completed" },
        { status: "cancelled" },
        { status: "skipped" },
      ],
    });
    expect(() => process.kill(pid, 0)).toThrow();
  },
);

test("rejects a stale expected workspace before launching a fresh Codex session", async () => {
  const id = await register();
  await expect(
    app.codex.open(id, {
      expectedWorkspace: {
        workspaceId: id,
        workspaceRevision: 2,
        workingDirectory: directory,
      },
    }),
  ).rejects.toMatchObject({ code: "workspace" });
});
