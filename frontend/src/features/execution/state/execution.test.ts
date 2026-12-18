import { afterEach, expect, test, vi } from "vitest";
import {
  ExecutionError,
  postExecution,
  readExecution,
  type ExecutionSnapshot,
} from "../api/executions";

vi.mock(import("../api/executions"), async (load) => ({
  ...(await load()),
  postExecution: vi.fn(),
  readExecution: vi.fn(),
}));

const request = {
  blueprintId: "blueprint",
  blueprintRevision: 1,
  workspaceId: "workspace",
  workspaceRevision: 1,
  inputs: [],
};
const running: ExecutionSnapshot = {
  id: "run",
  status: "running",
  blueprint: { id: request.blueprintId, revision: 1 },
  workspace: { id: request.workspaceId, revision: 1 },
  createdAt: "2026-12-17T00:00:00.000Z",
  nodes: [],
};

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.resetModules();
});

test("polls without overlap, recovers on retry, and stops on a terminal snapshot", async () => {
  vi.useFakeTimers();
  const { pollExecution, retryExecution, startExecution } =
    await import("./index");
  const first = Promise.withResolvers<ExecutionSnapshot>();
  const terminal: ExecutionSnapshot = {
    ...running,
    status: "completed",
    output: "",
  };
  vi.mocked(postExecution).mockResolvedValueOnce({ id: "run" });
  vi.mocked(readExecution)
    .mockReturnValueOnce(first.promise)
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce(terminal);

  await startExecution(request, "Blueprint", "Workspace");
  const stop = pollExecution("run");
  await vi.advanceTimersByTimeAsync(2000);
  expect(readExecution).toHaveBeenCalledTimes(1);
  first.resolve(running);
  await vi.advanceTimersByTimeAsync(1000);
  await expect(
    startExecution(request, "Blueprint", "Workspace"),
  ).rejects.toBeInstanceOf(ExecutionError);
  expect(postExecution).toHaveBeenCalledTimes(1);
  stop();

  retryExecution();
  const stopRetry = pollExecution("run");
  await vi.advanceTimersByTimeAsync(5000);
  expect(readExecution).toHaveBeenCalledTimes(3);
  stopRetry();
  vi.mocked(postExecution).mockResolvedValueOnce({ id: "next" });
  await expect(
    startExecution(request, "Blueprint", "Workspace"),
  ).resolves.toBeUndefined();
});

test("stops polling when the execution disappears and accepts a new run", async () => {
  vi.useFakeTimers();
  const { pollExecution, startExecution } = await import("./index");
  vi.mocked(postExecution)
    .mockResolvedValueOnce({ id: "run" })
    .mockResolvedValueOnce({ id: "next" });
  vi.mocked(readExecution)
    .mockResolvedValueOnce(running)
    .mockRejectedValueOnce(new ExecutionError("execution_missing", "Missing"));

  await startExecution(request, "Blueprint", "Workspace");
  const stop = pollExecution("run");
  await vi.advanceTimersByTimeAsync(5000);
  expect(readExecution).toHaveBeenCalledTimes(2);
  stop();

  await expect(
    startExecution(request, "Blueprint", "Workspace"),
  ).resolves.toBeUndefined();
  expect(postExecution).toHaveBeenCalledTimes(2);
});

test("aborts reads and ignores responses from a disposed poll", async () => {
  vi.useFakeTimers();
  const { pollExecution, startExecution } = await import("./index");
  const pending = Promise.withResolvers<ExecutionSnapshot>();
  vi.mocked(postExecution).mockResolvedValueOnce({ id: "replacement" });
  vi.mocked(readExecution).mockReturnValueOnce(pending.promise);
  await startExecution(request, "Blueprint", "Workspace");
  const stop = pollExecution("replacement");
  stop();
  expect(vi.mocked(readExecution).mock.calls[0]?.[1].aborted).toBe(true);
  pending.resolve({ ...running, id: "replacement" });
  await vi.advanceTimersByTimeAsync(5000);
  expect(readExecution).toHaveBeenCalledTimes(1);
});
