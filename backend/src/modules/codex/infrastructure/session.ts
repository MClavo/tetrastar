import { z } from "zod";
import {
  CodexError,
  type CodexSession,
  type SessionReference,
  type WorkspaceContext,
} from "../application/contracts.ts";
import type { Client } from "./client.ts";
import { collectTurn, relevant } from "./events.ts";

const account = z.object({
  account: z.object({ type: z.string().min(1) }).nullable(),
  requiresOpenaiAuth: z.boolean(),
});
const thread = z.object({ id: z.string().min(1), cwd: z.string() });
const sandboxPolicy = z.discriminatedUnion("type", [
  z.object({ type: z.literal("readOnly"), networkAccess: z.boolean() }),
  z.object({
    type: z.literal("workspaceWrite"),
    networkAccess: z.boolean(),
    writableRoots: z.array(z.string()),
    excludeTmpdirEnvVar: z.boolean(),
    excludeSlashTmp: z.boolean(),
  }),
]);
const established = z.object({
  thread,
  cwd: z.string(),
  sandbox: z.unknown(),
  approvalPolicy: z.unknown(),
  approvalsReviewer: z.unknown(),
  runtimeWorkspaceRoots: z.array(z.string()).optional(),
});
const acknowledged = z.object({ turn: z.object({ id: z.string().min(1) }) });

export async function connect(client: Client) {
  try {
    await client.initialize();
    const response = account.safeParse(
      await client.request("account/read", { refreshToken: false }),
    );
    if (!response.success) throw new CodexError("initialization");
    if (response.data.requiresOpenaiAuth && !response.data.account)
      throw new CodexError("authentication");
  } catch (error) {
    if (error instanceof CodexError && error.code !== "request") throw error;
    throw new CodexError("initialization");
  }
}

export async function establish(
  client: Client,
  workspace: WorkspaceContext,
  resumeId: string | undefined,
  readOnly: boolean,
  revalidate: () => Promise<void>,
): Promise<CodexSession> {
  const cwd = workspace.workingDirectory;
  if (resumeId !== undefined) {
    const saved = z.object({ thread }).safeParse(
      await client.request("thread/read", {
        threadId: resumeId,
        includeTurns: false,
      }),
    );
    if (!saved.success) throw new CodexError("protocol");
    if (saved.data.thread.id !== resumeId || saved.data.thread.cwd !== cwd)
      throw new CodexError("workspace");
  }
  await revalidate();
  const options = {
    cwd,
    approvalPolicy: "never",
    approvalsReviewer: "user",
    ...(readOnly ? { sandbox: "read-only" } : {}),
    config: {
      "sandbox_workspace_write.network_access": false,
      "sandbox_workspace_write.exclude_tmpdir_env_var": true,
      "sandbox_workspace_write.exclude_slash_tmp": true,
    },
  };
  const response = established.safeParse(
    resumeId === undefined
      ? await client.request("thread/start", options)
      : await client.request("thread/resume", {
          ...options,
          threadId: resumeId,
          excludeTurns: true,
        }),
  );
  if (!response.success) throw new CodexError("protocol");
  const {
    thread: { id: threadId, cwd: threadCwd },
    sandbox: rawSandbox,
  } = response.data;
  if (
    threadCwd !== cwd ||
    response.data.cwd !== cwd ||
    (resumeId !== undefined && resumeId !== threadId)
  )
    throw new CodexError("workspace");
  const sandbox = sandboxPolicy.safeParse(rawSandbox).data;
  if (
    !sandbox ||
    response.data.approvalPolicy !== "never" ||
    response.data.approvalsReviewer !== "user" ||
    sandbox.networkAccess ||
    (sandbox.type === "workspaceWrite" &&
      (readOnly ||
        !sandbox.excludeTmpdirEnvVar ||
        !sandbox.excludeSlashTmp ||
        sandbox.writableRoots.some((root) => root !== cwd) ||
        response.data.runtimeWorkspaceRoots?.some((root) => root !== cwd)))
  )
    throw new CodexError("permissions");

  const reference: SessionReference = Object.freeze({ threadId, workspace });
  type ActiveTurn = {
    early: [string, unknown][];
    ready: Promise<void>;
    collector?: ReturnType<typeof collectTurn>;
    interrupt?: Promise<void>;
    deadline?: NodeJS.Timeout;
  };
  let active: ActiveTurn | undefined;
  client.listen(
    (method, params) => {
      if (!active || !relevant(method, params, threadId)) return;
      if (active.collector) active.collector.receive(method, params);
      else active.early.push([method, params]);
    },
    (error) => active?.collector?.fail(error),
  );

  async function interrupt(turn: ActiveTurn) {
    await turn.ready;
    const collector = turn.collector;
    if (active !== turn || !collector || collector.done) return;
    try {
      await client.request("turn/interrupt", {
        threadId,
        turnId: collector.turnId,
      });
      if (!collector.done) {
        turn.deadline = setTimeout(
          () => client.stop(new CodexError("timeout")),
          client.timeoutMs,
        );
      }
    } catch (error) {
      if (collector.done) return;
      client.stop(
        error instanceof CodexError ? error : new CodexError("request"),
      );
      await client.closed;
      throw error;
    }
  }

  return {
    reference,
    close: () => client.close(),
    async interrupt() {
      if (active) await (active.interrupt ??= interrupt(active));
    },
    async run(prompt, observe = () => {}) {
      if (active) throw new CodexError("busy");
      if (client.failure) throw client.failure;
      const ready = Promise.withResolvers<void>();
      const turn: ActiveTurn = { early: [], ready: ready.promise };
      active = turn;
      try {
        await revalidate();
        const response = acknowledged.safeParse(
          await client.request("turn/start", {
            threadId,
            cwd,
            input: [{ type: "text", text: prompt, text_elements: [] }],
          }),
        );
        if (!response.success) throw new CodexError("protocol");
        const collector = collectTurn(
          reference,
          response.data.turn.id,
          observe,
        );
        turn.collector = collector;
        collector.start();
        for (const [method, params] of turn.early)
          collector.receive(method, params);
        turn.early = [];
        if (client.failure) collector.fail(client.failure);
        ready.resolve();
        return await collector.result;
      } catch (error) {
        if (turn.collector) {
          client.stop(
            error instanceof CodexError ? error : new CodexError("protocol"),
          );
          turn.collector.fail(client.failure ?? new CodexError("protocol"));
          return await turn.collector.result;
        }
        await client.close();
        throw error;
      } finally {
        clearTimeout(turn.deadline);
        active = undefined;
        ready.resolve();
      }
    },
  };
}
