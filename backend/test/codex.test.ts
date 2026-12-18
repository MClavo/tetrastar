import { expect, test } from "vitest";
import { resolveWorkspace } from "../src/modules/codex/application/workspace.ts";
import { lineDecoder } from "../src/modules/codex/infrastructure/client.ts";
import { collectTurn } from "../src/modules/codex/infrastructure/events.ts";
import {
  DirectoryError,
  WorkspaceRevisionConflict,
} from "../src/modules/workspaces/index.ts";

test("classifies a revision conflict from workspace resolution", async () => {
  await expect(
    resolveWorkspace(
      () => Promise.reject(new WorkspaceRevisionConflict()),
      "project",
    ),
  ).rejects.toMatchObject({ code: "workspace" });
});

test.each([
  new Error("Database failure"),
  new DirectoryError("filesystem_error"),
])(
  "preserves infrastructure errors from workspace resolution (%s)",
  async (error) => {
    await expect(
      resolveWorkspace(() => Promise.reject(error), "project"),
    ).rejects.toBe(error);
  },
);

test("frames split UTF-8 bytes and multiple messages across controlled chunks", () => {
  const decode = lineDecoder();
  const bytes = Buffer.from('{"text":"olé"}\n{}\n{');
  const split = bytes.indexOf("é") + 1;
  expect([...decode(bytes.subarray(0, split))]).toEqual([]);
  expect([...decode(bytes.subarray(split))]).toEqual(['{"text":"olé"}', "{}"]);
  expect([...decode(Buffer.from("}\n"))]).toEqual(["{}"]);
});

test.each([
  { phases: ["commentary", "partial_answer"], output: "" },
  { phases: [null, "commentary"], output: "message 0" },
  { phases: ["final_answer", null], output: "message 0" },
  { phases: [null, null], output: "message 1" },
])(
  "selects completed answers for phases $phases",
  async ({ phases, output }) => {
    const ref = {
      threadId: "thread",
      workspace: {
        workspaceId: "workspace",
        workspaceRevision: 1,
        workingDirectory: "/project",
      },
    };
    const turn = collectTurn(ref, "turn", () => {});
    const scope = { threadId: "thread", turnId: "turn" };
    turn.start();
    turn.receive("item/agentMessage/delta", {
      ...scope,
      itemId: "unfinished",
      delta: "stale",
    });
    phases.forEach((phase, index) =>
      turn.receive("item/completed", {
        ...scope,
        item: {
          type: "agentMessage",
          id: String(index),
          phase,
          text: "message " + index,
        },
      }),
    );
    turn.receive("turn/completed", {
      threadId: "thread",
      turn: { id: "turn", status: "completed", items: [] },
    });
    expect(await turn.result).toMatchObject({ status: "completed", output });
  },
);
