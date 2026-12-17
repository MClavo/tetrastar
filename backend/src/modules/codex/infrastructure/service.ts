import { isAbsolute } from "node:path";
import { z } from "zod";
import { homedir } from "node:os";
import { CodexError, type SessionReference } from "../application/contracts.ts";
import {
  resolveWorkspace,
  type ResolveWorkspace,
} from "../application/workspace.ts";
import { startClient, type Client, type LaunchOptions } from "./client.ts";
import { connect, establish } from "./session.ts";

const reference = z.object({
  threadId: z.string().min(1),
  workspace: z.object({
    workspaceId: z.string().min(1),
    workspaceRevision: z.int().positive(),
    workingDirectory: z.string().refine(isAbsolute),
  }),
});

export function codexService(
  resolve: ResolveWorkspace,
  launchOptions: LaunchOptions = {},
) {
  const clients = new Set<Client>();
  let closed = false;
  async function launch(cwd: string) {
    if (closed) throw new CodexError("closed");
    const client = startClient(cwd, launchOptions);
    clients.add(client);
    client.closed.then(
      () => clients.delete(client),
      () => clients.delete(client),
    );
    try {
      await connect(client);
      return client;
    } catch (error) {
      await client.close();
      throw error;
    }
  }
  return {
    async availability() {
      try {
        const client = await launch(homedir());
        await client.close();
        return { available: true } as const;
      } catch (error) {
        return {
          available: false,
          error:
            error instanceof CodexError
              ? error
              : new CodexError("initialization"),
        } as const;
      }
    },
    async open(
      workspaceId: string,
      options: { resume?: SessionReference; readOnly?: boolean } = {},
    ) {
      const { readOnly = false } = options;
      const parsed = reference.optional().safeParse(options.resume);
      if (!parsed.success) throw new CodexError("workspace");
      const resume = parsed.data;
      const workspace = await resolveWorkspace(
        resolve,
        workspaceId,
        resume?.workspace,
      );
      const client = await launch(workspace.workingDirectory);
      try {
        return await establish(
          client,
          workspace,
          resume?.threadId,
          readOnly,
          async () => {
            await resolveWorkspace(resolve, workspaceId, workspace);
          },
        );
      } catch (error) {
        await client.close();
        throw error;
      }
    },
    async close() {
      closed = true;
      await Promise.all(Array.from(clients, (client) => client.close()));
    },
  };
}
