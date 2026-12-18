import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { z } from "zod";
import capture from "./fixtures/codex-0.177.4.json" with { type: "json" };

const mode = process.argv[2] ?? "normal";
assert.deepEqual(process.argv.slice(3), ["app-server", "--stdio"]);
const cwd = process.cwd();
const threadId = "thread-1";
const thread = { id: threadId, cwd };
const line = (value: unknown) => JSON.stringify(value) + "\n";
const send = (value: unknown) => process.stdout.write(line(value));
const request = z.object({
  id: z.int().optional(),
  method: z.string().optional(),
  params: z.unknown().optional(),
  result: z.unknown().optional(),
  error: z.unknown().optional(),
});
let initialized = false;
let first: number | undefined;
let turnId = "";
let serial = 0;
let interruptCount = 0;
if (mode === "linger") setInterval(() => {}, 1000);
if (mode === "launcher") {
  const descendant = spawn(
    process.execPath,
    ["-e", "setTimeout(() => {}, 10_000)"],
    {
      stdio: ["ignore", "inherit", "ignore"],
    },
  );
  descendant.unref();
  process.stdout.write(line({ method: "launcher/ready", params: {} }), () =>
    process.exit(0),
  );
}
function terminal(status: string, items: unknown[] = []) {
  return {
    method: "turn/completed",
    params: {
      threadId,
      turn: {
        id: turnId,
        status,
        items,
        error:
          status === "failed"
            ? { message: "private", codexErrorInfo: "other" }
            : null,
      },
    },
  };
}
for await (const raw of createInterface({ input: process.stdin })) {
  const { method, id, params, result, error } = request.parse(JSON.parse(raw));
  const reply = (result: unknown) => send({ id, result });
  if (method === "initialize") {
    assert.equal(
      z.object({ clientInfo: z.object({ name: z.string() }) }).parse(params)
        .clientInfo.name,
      "tetrastar",
    );
    console.error("stderr is not protocol data");
    if (mode === "execution-handshake") {
      writeFileSync("execution-handshake", String(process.pid));
      continue;
    }
    if (mode === "bad-init") reply({});
    else reply(capture.initialize);
    continue;
  }
  if (method === "initialized") {
    initialized = true;
    continue;
  }
  assert(initialized);
  switch (method) {
    case "account/read":
      reply({
        requiresOpenaiAuth: true,
        account: mode === "signed-out" ? null : { type: "chatgpt" },
      });
      break;
    case "thread/read":
      assert.deepEqual(params, { threadId, includeTurns: false });
      reply({
        thread: mode === "moved" ? { ...thread, cwd: "/other" } : thread,
      });
      break;
    case "thread/start":
    case "thread/resume": {
      const expected =
        method === "thread/resume" ? { threadId, excludeTurns: true } : {};
      const readOnly = ["readonly", "wrong-mode"].includes(mode);
      assert.deepEqual(params, {
        ...expected,
        cwd,
        approvalPolicy: "never",
        approvalsReviewer: "user",
        ...(readOnly ? { sandbox: "read-only" } : {}),
        config: {
          "sandbox_workspace_write.network_access": false,
          "sandbox_workspace_write.exclude_tmpdir_env_var": true,
          "sandbox_workspace_write.exclude_slash_tmp": true,
        },
      });
      const sandbox = ["extra-root", "wrong-mode", "workspace-write"].includes(
        mode,
      )
        ? {
            type: "workspaceWrite",
            networkAccess: false,
            writableRoots: mode === "extra-root" ? [cwd + "-other"] : [cwd],
            excludeTmpdirEnvVar: true,
            excludeSlashTmp: true,
          }
        : {
            type: mode === "unsafe" ? "dangerFullAccess" : "readOnly",
            networkAccess: mode === "network",
          };
      reply({
        ...capture.threadStart,
        thread: {
          ...capture.threadStart.thread,
          ...thread,
          environments: [
            { environmentId: "local", cwd, runtimeWorkspaceRoots: [cwd] },
          ],
        },
        cwd,
        runtimeWorkspaceRoots:
          mode === "extra-runtime-root" ? [cwd, cwd + "-other"] : [cwd],
        approvalPolicy: mode === "on-request" ? "on-request" : "never",
        approvalsReviewer: mode === "automatic" ? "auto_review" : "user",
        sandbox:
          mode === "extra-runtime-root"
            ? {
                type: "workspaceWrite",
                networkAccess: false,
                writableRoots: [],
                excludeTmpdirEnvVar: true,
                excludeSlashTmp: true,
              }
            : sandbox,
      });
      break;
    }
    case "turn/start": {
      const prompt = z
        .object({ input: z.tuple([z.object({ text: z.string() })]) })
        .parse(params).input[0].text;
      assert.deepEqual(params, {
        threadId,
        cwd,
        input: [{ type: "text", text: prompt, text_elements: [] }],
      });
      turnId = "turn-" + ++serial;
      const scope = { threadId, turnId };
      const ack = {
        id,
        result: { turn: { id: turnId, status: "inProgress", items: [] } },
      };
      if (prompt === "stream") {
        const message = {
          type: "agentMessage",
          id: "answer",
          text: "olé",
          phase: "final_answer",
        };
        const update = {
          method: "item/agentMessage/delta",
          params: { ...scope, itemId: "answer", delta: "olé" },
        };
        const done = terminal("completed", [message]);
        const bytes = Buffer.from(
          [
            { method: "future/event", params: {} },
            { ...update, params: { ...update.params, threadId: "other" } },
            { ...update, params: { ...update.params, turnId: "other" } },
            update,
            {
              method: "item/started",
              params: {
                ...scope,
                item: {
                  type: "commandExecution",
                  id: "cmd",
                  status: "inProgress",
                  exitCode: null,
                },
              },
            },
            {
              method: "item/completed",
              params: {
                ...scope,
                item: {
                  type: "mcpToolCall",
                  id: "tool",
                  tool: "find",
                  status: "completed",
                },
              },
            },
            {
              method: "item/completed",
              params: {
                ...scope,
                item: {
                  type: "fileChange",
                  id: "file",
                  status: "completed",
                  changes: [{ path: "a" }],
                },
              },
            },
            { method: "item/completed", params: { ...scope, item: message } },
            {
              method: "thread/tokenUsage/updated",
              params: {
                ...scope,
                tokenUsage: {
                  last: { inputTokens: 3, outputTokens: 2, totalTokens: 5 },
                },
              },
            },
            {
              method: "turn/completed",
              params: {
                threadId,
                turn: { id: "other", status: "failed", items: [] },
              },
            },
            done,
            done,
            ack,
          ]
            .map(line)
            .join(""),
        );
        process.stdout.write(bytes);
        break;
      }
      if (prompt === "early completion") {
        send(terminal("completed"));
        send(ack);
        break;
      }
      send(ack);
      switch (prompt) {
        case "invalid":
          send({
            method: "turn/completed",
            params: {
              threadId,
              turn: { id: turnId, status: "inProgress", items: [] },
            },
          });
          break;
        case "exit":
          process.exit(1);
          break;
        case "wait":
          if (mode === "execution-turn")
            writeFileSync("execution-turn", String(process.pid));
          break;
        case "approval":
          send({
            method: "item/commandExecution/requestApproval",
            id: 99,
            params: scope,
          });
          break;
        case "unknown":
          send({ method: "future/request", id: 100, params: scope });
          break;
        case "fail":
          send(terminal("failed"));
          break;
        case "malformed":
          process.stdout.write("not-json\n");
          break;
        case "interrupt count":
          send(
            terminal("completed", [
              {
                type: "agentMessage",
                id: "count",
                text: String(interruptCount),
              },
            ]),
          );
          break;
        default: {
          const complete = () =>
            send(
              terminal("completed", [
                { type: "agentMessage", id: "final", text: prompt },
              ]),
            );
          if (mode === "execution-gated") {
            writeFileSync("execution-turn", String(process.pid));
            const timer = setInterval(() => {
              if (!existsSync("release-execution")) return;
              clearInterval(timer);
              complete();
            }, 25);
            timer.unref();
          } else complete();
        }
      }
      break;
    }
    case "turn/interrupt":
      assert.deepEqual(params, { threadId, turnId });
      interruptCount++;
      if (mode === "interrupt-race") {
        send(terminal("completed"));
        send({ id, error: { code: -32602, message: "no active turn" } });
      } else {
        reply({});
        if (mode !== "stalled") send(terminal("interrupted"));
      }
      break;
    case "first":
      first = id;
      break;
    case "second":
      reply(2);
      send({ method: "notice", params: {} });
      send({ id: first, result: 1 });
      break;
    case "reject":
      send({ id, error: { code: -32602, message: "secret" } });
      break;
    case "hang":
      writeFileSync("ready.pid", String(process.pid));
      break;
    case undefined:
      writeFileSync("response.json", JSON.stringify({ id, result, error }));
      break;
    default:
      assert.fail("Unexpected method");
  }
}
