import { createNode } from "@tetrastar/blueprints";
import { expect, test, vi } from "vitest";
import {
  CodexError,
  type CodexSession,
  type ExecutionResult,
} from "../src/modules/codex/index.ts";
import {
  executionService,
  nodeExecutors,
  type ExecutionContext,
  type StartResult,
} from "../src/modules/execution/index.ts";

const workspace = {
  workspaceId: "workspace",
  workspaceRevision: 1,
  workingDirectory: "/project",
};
const resolved = {
  id: workspace.workspaceId,
  revision: 1,
  workingDirectory: workspace.workingDirectory,
};
const resolveWorkspace = () => Promise.resolve({ ...resolved });

function request(withCodex = true) {
  const input = {
    ...createNode("input", "Input", 1),
    variables: [{ name: "task", description: "", required: false }],
  };
  const first = {
    ...createNode("first", "Codex", 1),
    prompt: "{{input_1.task}}/{{input_1.task}}",
  };
  const second = {
    ...createNode("second", "Codex", 2),
    prompt: "{{codex_1.output}}",
  };
  const output = {
    ...createNode("output", "Output", 1),
    template: withCodex ? "result={{codex_2.output}}" : "{{input_1.task}}",
  };
  const steps = withCodex ? [input, first, second, output] : [input, output];
  return {
    ...workspace,
    inputs: {},
    definition: {
      nodes: Object.fromEntries(steps.map((node) => [node.id, node])),
      positions: Object.fromEntries(
        steps.map(({ id }) => [id, { x: 0, y: 0 }]),
      ),
      issued: { Input: 1, Output: 1, Codex: 2 },
      links: steps.slice(1).map(({ id }, index) => ({
        id: "link-" + id,
        source: steps[index]?.id,
        target: id,
      })),
    },
  };
}

function accepted(result: StartResult) {
  if (!result.ok) throw new Error(JSON.stringify(result.failure));
  return result;
}

function result(output: string, context = workspace): ExecutionResult {
  return {
    status: "completed",
    workspace: context,
    output,
    threadId: "thread",
    turnId: "turn",
  };
}

function session(output: string) {
  return {
    reference: { workspace, threadId: "thread" },
    run: vi.fn<CodexSession["run"]>().mockResolvedValue(result(output)),
    close: vi.fn<CodexSession["close"]>().mockResolvedValue(undefined),
    interrupt: vi.fn<CodexSession["interrupt"]>(),
  };
}

test("runs Codex nodes in fresh sessions and hands off only explicitly referenced text", async () => {
  const first = session("{{input_1.task}}");
  const second = session("");
  const firstTurn = Promise.withResolvers<ExecutionResult>();
  const runStarted = Promise.withResolvers<void>();
  first.run.mockImplementationOnce(() => {
    runStarted.resolve();
    return firstTurn.promise;
  });
  const firstClosing = Promise.withResolvers<void>();
  const closeStarted = Promise.withResolvers<void>();
  first.close.mockImplementationOnce(() => {
    closeStarted.resolve();
    return firstClosing.promise;
  });
  const open = vi
    .fn()
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce(second);
  const service = executionService(resolveWorkspace, nodeExecutors(open));

  const run = accepted(
    await service.start({ ...request(), inputs: { task: "  work  " } }),
  );
  await runStarted.promise;
  const running = service.current();
  expect(running).toMatchObject({
    id: run.id,
    status: "running",
    nodes: [
      { status: "completed" },
      { status: "running" },
      { status: "pending" },
      { status: "pending" },
    ],
  });
  expect(first.run).toHaveBeenCalledWith("  work  /  work  ");
  expect(open).toHaveBeenCalledTimes(1);

  firstTurn.resolve(result("{{input_1.task}}"));
  await closeStarted.promise;
  expect(open).toHaveBeenCalledTimes(1);
  expect(await service.start(request())).toMatchObject({
    failure: { code: "execution_busy" },
  });
  firstClosing.resolve();
  const terminal = await run.completion;
  expect(open.mock.calls).toEqual([
    [workspace.workspaceId, { expectedWorkspace: workspace }],
    [workspace.workspaceId, { expectedWorkspace: workspace }],
  ]);
  expect(second.run).toHaveBeenCalledWith("{{input_1.task}}");
  expect(first.close).toHaveBeenCalledTimes(1);
  expect(second.close).toHaveBeenCalledTimes(1);
  expect(terminal).toMatchObject({
    status: "completed",
    workspace,
    output: "result=",
    nodes: [
      { status: "completed" },
      { status: "completed", output: "{{input_1.task}}" },
      { status: "completed", output: "" },
      { status: "completed", output: "result=" },
    ],
  });
  expect(Object.isFrozen(terminal.nodes[0])).toBe(true);
  for (const node of terminal.nodes) {
    expect(Date.parse(node.startedAt ?? "")).toBeLessThanOrEqual(
      Date.parse(node.endedAt ?? ""),
    );
  }
  expect(running?.nodes[1]?.status).toBe("running");
  expect(service.current()).toBeUndefined();
});

test("reserves admission atomically and releases it after a direct run", async () => {
  const gate = Promise.withResolvers<typeof resolved>();
  const resolver = vi.fn(resolveWorkspace).mockReturnValueOnce(gate.promise);
  const open = vi.fn();
  const service = executionService(resolver, nodeExecutors(open));
  const pending = service.start(request(false));
  expect(await service.start(request())).toMatchObject({
    failure: { code: "execution_busy" },
  });
  gate.resolve(resolved);
  expect(await accepted(await pending).completion).toMatchObject({
    status: "completed",
    output: "",
  });
  expect(
    await accepted(await service.start(request(false))).completion,
  ).toMatchObject({ status: "completed" });
  expect(open).not.toHaveBeenCalled();
});

test("passes immutable context and preserves completed results when a fake executor throws", async () => {
  const contexts: ExecutionContext[] = [];
  const base = nodeExecutors(vi.fn());
  const output = vi.fn(base.Output);
  const service = executionService(resolveWorkspace, {
    ...base,
    Output: output,
    Codex: (node, context) => {
      contexts.push(context);
      if (node.id === "second")
        return Promise.reject(new Error("private diagnostic"));
      return Promise.resolve({ status: "completed", output: "saved" });
    },
  });
  const terminal = await accepted(await service.start(request())).completion;
  expect(terminal).toMatchObject({
    status: "failed",
    failure: { nodeId: "second", reason: "unexpected" },
    nodes: [
      { status: "completed" },
      { status: "completed", output: "saved" },
      { status: "failed" },
      { status: "skipped" },
    ],
  });
  expect(JSON.stringify(terminal)).not.toContain("private diagnostic");
  expect(contexts.map(({ outputs }) => outputs)).toEqual([
    {},
    { "codex_1.output": "saved" },
  ]);
  expect(
    contexts.every(
      (context) => Object.isFrozen(context) && Object.isFrozen(context.outputs),
    ),
  ).toBe(true);
  expect(output).not.toHaveBeenCalled();
});

test("rejects malformed or unavailable references before opening a session", async () => {
  const open = vi.fn();
  const executors = nodeExecutors(open);
  const context = { executionId: "run", workspace, inputs: {}, outputs: {} };
  const signal = new AbortController().signal;
  for (const prompt of ["{{invalid", "{{input_1.missing}}"]) {
    expect(
      await executors.Codex(
        { type: "Codex", id: "first", referenceKey: "codex_1", prompt },
        context,
        signal,
      ),
    ).toMatchObject({
      status: "failed",
      failure: { reason: "unresolved_reference" },
    });
    expect(
      await executors.Output(
        {
          type: "Output",
          id: "output",
          referenceKey: "output_1",
          template: prompt,
        },
        context,
        signal,
      ),
    ).toMatchObject({
      status: "failed",
      failure: { reason: "unresolved_reference" },
    });
  }
  expect(open).not.toHaveBeenCalled();
});

test("counts repeated references and literal text against the prompt limit", async () => {
  const first = session("next");
  const second = session("done");
  const open = vi
    .fn()
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce(second);
  const service = executionService(
    resolveWorkspace,
    nodeExecutors(open, { prompt: 5, output: 100 }),
  );
  const oversized = accepted(
    await service.start({ ...request(), inputs: { task: "abc" } }),
  );
  expect(await oversized.completion).toMatchObject({
    status: "failed",
    failure: {
      code: "node_failed",
      nodeId: "first",
      reason: "template_too_large",
    },
    nodes: [
      { status: "completed" },
      { status: "failed" },
      { status: "skipped" },
      { status: "skipped" },
    ],
  });
  expect(open).not.toHaveBeenCalled();

  const boundary = accepted(
    await service.start({ ...request(), inputs: { task: "ab" } }),
  );
  expect(await boundary.completion).toMatchObject({ status: "completed" });
  expect(first.run).toHaveBeenCalledWith("ab/ab");
});

test("bounds retained output by its JSON-escaped length", async () => {
  const service = executionService(
    resolveWorkspace,
    nodeExecutors(vi.fn(), { prompt: 100, output: 12 }),
  );
  const output = "\u0000\u0001";
  const blueprint = { id: "blueprint", revision: 1 };
  const boundary = accepted(
    await service.start({
      ...request(false),
      blueprint,
      inputs: { task: output },
    }),
  );
  await boundary.completion;
  expect(JSON.stringify(service.get(boundary.id))).toContain(
    '"output":' + JSON.stringify(output),
  );

  const oversized = accepted(
    await service.start({
      ...request(false),
      blueprint,
      inputs: { task: output + "a" },
    }),
  );
  await oversized.completion;
  const snapshot = service.get(oversized.id);
  const failure = {
    code: "node_failed",
    nodeId: "output",
    reason: "template_too_large",
    message: "The rendered template exceeds the execution size limit.",
  };
  expect(snapshot).toMatchObject({
    status: "failed",
    failure,
    nodes: [{ status: "completed" }, { status: "failed", failure }],
  });
  expect(snapshot).not.toHaveProperty("output");
});

test("rejects invalid executor results before publishing outputs", async () => {
  const base = nodeExecutors(vi.fn());
  const service = executionService(resolveWorkspace, {
    ...base,
    Codex: () =>
      Promise.resolve({
        status: "failed",
        failure: {
          code: "node_failed",
          nodeId: "wrong",
          reason: "codex",
          message: "private",
        },
      }),
  });
  expect(
    await accepted(await service.start(request())).completion,
  ).toMatchObject({
    status: "failed",
    failure: { reason: "invalid_executor_result" },
  });
});

test.each(["revision", "path", "deleted"] as const)(
  "fails if the workspace changes during a turn (%s)",
  async (change) => {
    const first = session("unused");
    let changed = false;
    const resolver = () => {
      if (!changed) return Promise.resolve(resolved);
      if (change === "deleted") return Promise.reject(new Error("missing"));
      return Promise.resolve(
        change === "revision"
          ? { ...resolved, revision: 2 }
          : { ...resolved, workingDirectory: "/changed" },
      );
    };
    first.run.mockImplementationOnce(() => {
      changed = true;
      return Promise.resolve(result("discarded"));
    });
    const open = vi.fn().mockResolvedValue(first);
    const service = executionService(resolver, nodeExecutors(open));
    const terminal = await accepted(await service.start(request())).completion;
    expect(terminal).toMatchObject({
      status: "failed",
      workspace,
      failure: { reason: "workspace" },
    });
    expect(terminal.nodes[1]).not.toHaveProperty("output");
    expect(first.close).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
  },
);

test("rejects stale workspace selections and waits for in-flight admission on shutdown", async () => {
  const gate = Promise.withResolvers<typeof resolved>();
  const resolver = vi.fn(resolveWorkspace);
  const open = vi.fn();
  const service = executionService(resolver, nodeExecutors(open));
  expect(
    await service.start({ ...request(), workspaceRevision: 2 }),
  ).toMatchObject({ failure: { code: "workspace_changed" } });
  resolver.mockReturnValueOnce(gate.promise);
  const starting = service.start(request());
  const closing = service.close();
  expect(await service.start(request())).toMatchObject({
    failure: { code: "execution_closed" },
  });
  gate.resolve(resolved);
  expect(await starting).toMatchObject({
    failure: { code: "execution_closed" },
  });
  await closing;
  expect(open).not.toHaveBeenCalled();
});

test.each(["open", "turn", "cleanup"] as const)(
  "shuts down cleanly during %s",
  async (phase) => {
    const turn = Promise.withResolvers<ExecutionResult>();
    const opened = Promise.withResolvers<CodexSession>();
    const reached = Promise.withResolvers<void>();
    const cleanup = Promise.withResolvers<void>();
    const first = session("discarded");
    first.run.mockImplementation(async () => {
      if (phase === "turn") {
        reached.resolve();
        return turn.promise;
      }
      return result("discarded");
    });
    first.close.mockImplementation(async () => {
      if (phase === "cleanup") {
        reached.resolve();
        await cleanup.promise;
      }
      turn.resolve(result("discarded"));
    });
    const open = vi.fn(async () => {
      if (phase === "open") {
        reached.resolve();
        return opened.promise;
      }
      return first;
    });
    const service = executionService(resolveWorkspace, nodeExecutors(open));
    const active = accepted(await service.start(request()));
    await reached.promise;
    const closing = service.close();
    const repeated = service.close();
    opened.resolve(first);
    cleanup.resolve();
    await Promise.all([closing, repeated]);
    expect(await active.completion).toMatchObject({
      status: "cancelled",
      nodes: [
        { status: "completed" },
        { status: "cancelled" },
        { status: "skipped" },
        { status: "skipped" },
      ],
    });
    expect(first.close).toHaveBeenCalledTimes(1);
    expect(first.run).toHaveBeenCalledTimes(phase === "open" ? 0 : 1);
    expect(open).toHaveBeenCalledTimes(1);
  },
);

test.each([
  "failed",
  "interrupted",
  "session workspace",
  "result workspace",
  "cleanup",
  "rejection",
] as const)(
  "closes the session and stops downstream execution on %s",
  async (scenario) => {
    const first = session("discarded");
    const moved = { ...workspace, workingDirectory: "/changed" };
    const error = new CodexError("execution");
    if (scenario === "failed") {
      first.run.mockResolvedValue({
        ...result("discarded"),
        status: "failed",
        error,
      });
      first.close.mockRejectedValue(Error("secondary cleanup error"));
    }
    if (scenario === "interrupted")
      first.run.mockResolvedValue({
        ...result("discarded"),
        status: "interrupted",
      });
    if (scenario === "result workspace")
      first.run.mockResolvedValue(result("discarded", moved));
    if (scenario === "cleanup")
      first.close.mockRejectedValue(Error("cleanup error"));
    if (scenario === "rejection")
      first.run.mockRejectedValue(Error("turn rejected"));

    const open = vi
      .fn()
      .mockResolvedValue(
        scenario === "session workspace"
          ? { ...first, reference: { ...first.reference, workspace: moved } }
          : first,
      );
    const service = executionService(resolveWorkspace, nodeExecutors(open));
    const terminal = await accepted(await service.start(request())).completion;
    expect(terminal.status).toBe(
      scenario === "interrupted" ? "cancelled" : "failed",
    );
    if (scenario !== "interrupted") {
      const reason = scenario.endsWith("workspace")
        ? "workspace"
        : scenario === "cleanup"
          ? "cleanup"
          : "codex";
      expect(terminal.failure).toMatchObject({ reason });
    }
    expect(terminal.nodes[1]).not.toHaveProperty("output");
    expect(terminal.nodes.slice(2).map((node) => node.status)).toEqual([
      "skipped",
      "skipped",
    ]);
    expect(first.close).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
    if (scenario === "session workspace")
      expect(first.run).not.toHaveBeenCalled();
  },
);
