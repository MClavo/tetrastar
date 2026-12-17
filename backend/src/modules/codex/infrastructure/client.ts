import { execFile, spawn } from "node:child_process";
import { join } from "node:path";
import { z } from "zod";
import { CodexError } from "../application/contracts.ts";

const id = z.union([z.int(), z.string()]);
const envelope = z.object({
  id: id.optional(),
  method: z.string().min(1).optional(),
  params: z.unknown().optional(),
  result: z.unknown().optional(),
  error: z.object({ code: z.int(), message: z.string() }).optional(),
});
type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: CodexError) => void;
  timer: NodeJS.Timeout;
};

function deny(method: string) {
  switch (method) {
    case "item/commandExecution/requestApproval":
    case "item/fileChange/requestApproval":
      return { result: { decision: "cancel" } };
    case "item/permissions/requestApproval":
      return { result: { permissions: {}, scope: "turn" } };
    default:
      return { error: { code: -32601, message: "Interaction unsupported" } };
  }
}

export interface LaunchOptions {
  executable?: string;
  args?: readonly string[];
  timeoutMs?: number;
}

export function startClient(
  cwd: string,
  { executable = "codex", args = [], timeoutMs = 30_000 }: LaunchOptions = {},
) {
  const child = spawn(executable, [...args, "app-server", "--stdio"], {
    cwd,
    stdio: ["pipe", "pipe", "ignore"],
    windowsHide: true,
    detached: process.platform !== "win32",
  });
  const pending = new Map<number, Pending>();
  let sequence = 0;
  let failure: CodexError | undefined;
  let notify: ((method: string, params: unknown) => void) | undefined;
  let stopped: ((error: CodexError) => void) | undefined;
  const closed = Promise.withResolvers<void>();
  let killTimer: NodeJS.Timeout | undefined;

  function stop(error: CodexError) {
    if (failure) return;
    failure = error;
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(error);
    }
    pending.clear();
    child.stdin.end();
    scheduleCleanup();
    stopped?.(error);
    notify = stopped = undefined;
  }
  function scheduleCleanup() {
    if (killTimer) return;
    killTimer = setTimeout(() => {
      const pid = child.pid;
      const running = child.exitCode === null && child.signalCode === null;
      if (pid && process.platform !== "win32") {
        // A launcher can exit while its process group still holds stdout.
        try {
          process.kill(-pid, "SIGKILL");
        } catch {
          if (running) child.kill("SIGKILL");
        }
      } else if (pid && running) {
        const taskkill = join(
          process.env.SystemRoot ?? "C:\\Windows",
          "System32",
          "taskkill.exe",
        );
        const killer = execFile(
          taskkill,
          ["/PID", String(pid), "/T", "/F"],
          {
            windowsHide: true,
            timeout: 500,
          },
          () => {
            if (child.exitCode === null && child.signalCode === null)
              child.kill("SIGKILL");
            finishCleanup();
          },
        );
        killer.unref();
        return;
      }
      finishCleanup();
    }, 1500);
  }

  function finishCleanup() {
    stop(new CodexError("exited"));
    child.stdin.destroy();
    child.stdout.destroy();
    child.unref();
    closed.resolve();
  }

  const exited = () => stop(new CodexError("exited"));
  child.once("error", (error) =>
    stop(
      new CodexError(
        "code" in error && error.code === "ENOENT"
          ? "missing"
          : "initialization",
      ),
    ),
  );
  child.stdin.on("error", exited);
  child.stdout.on("error", exited);
  child.stdout.once("end", exited);
  // Let any buffered terminal messages drain before stopping on process exit.
  child.once("exit", scheduleCleanup);
  child.once("close", () => {
    exited();
    clearTimeout(killTimer);
    closed.resolve();
  });

  function send(message: unknown) {
    if (failure) throw failure;
    child.stdin.write(JSON.stringify(message) + "\n");
  }
  function receive(line: string) {
    const message = envelope.parse(JSON.parse(line));
    const { id, method, params, error, result } = message;
    if (method) {
      if (error || result !== undefined) throw new CodexError("protocol");
      if (id === undefined) notify?.(method, params);
      else {
        send({ id, ...deny(method) });
        stop(new CodexError("interaction"));
      }
      return;
    }
    if (
      typeof id !== "number" ||
      (result !== undefined) === (error !== undefined)
    )
      throw new CodexError("protocol");
    const entry = pending.get(id);
    if (!entry) throw new CodexError("protocol");
    pending.delete(id);
    clearTimeout(entry.timer);
    if (error) entry.reject(new CodexError("request", error.code));
    else entry.resolve(result);
  }

  const decode = lineDecoder();
  child.stdout.on("data", (chunk: Buffer) => {
    if (failure) return;
    try {
      for (const line of decode(chunk)) {
        if (failure) return;
        receive(line);
      }
    } catch (error) {
      stop(error instanceof CodexError ? error : new CodexError("protocol"));
    }
  });
  async function request(method: string, params: unknown) {
    const id = ++sequence;
    const response = Promise.withResolvers<unknown>();
    send({ id, method, params });
    const timer = setTimeout(() => stop(new CodexError("timeout")), timeoutMs);
    pending.set(id, { ...response, timer });
    return response.promise;
  }
  return {
    request,
    stop,
    timeoutMs,
    async initialize() {
      const result = await request("initialize", {
        clientInfo: { name: "tetrastar", title: "Tetrastar", version: "1.0.0" },
        capabilities: null,
      });
      if (!z.object({ userAgent: z.string() }).safeParse(result).success)
        throw new CodexError("initialization");
      send({ method: "initialized" });
    },
    listen(
      onNotification: NonNullable<typeof notify>,
      onStop: NonNullable<typeof stopped>,
    ) {
      if (failure) throw failure;
      notify = onNotification;
      stopped = onStop;
    },
    get failure() {
      return failure;
    },
    closed: closed.promise,
    close() {
      stop(new CodexError("closed"));
      return closed.promise;
    },
  };
}
export type Client = ReturnType<typeof startClient>;

export function lineDecoder() {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const maxLine = 16 * 1024 * 1024;
  let buffer = "";
  return function* decode(chunk: Uint8Array) {
    buffer += decoder.decode(chunk, { stream: true });
    let start = 0;
    for (
      let end = buffer.indexOf("\n");
      end !== -1;
      end = buffer.indexOf("\n", start)
    ) {
      if (end - start > maxLine) throw new CodexError("protocol");
      yield buffer.slice(start, end);
      start = end + 1;
    }
    buffer = buffer.slice(start);
    if (buffer.length > maxLine) throw new CodexError("protocol");
  };
}
