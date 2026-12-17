export type WorkspaceContext = Readonly<{
  workspaceId: string;
  workspaceRevision: number;
  workingDirectory: string;
}>;

export type SessionReference = Readonly<{
  threadId: string;
  workspace: WorkspaceContext;
}>;

const messages = {
  missing: "Codex executable not found.",
  initialization: "Could not initialize Codex.",
  authentication: "Sign in with the local Codex CLI.",
  workspace: "The workspace or thread directory has changed.",
  permissions: "Codex did not confirm a supported sandbox.",
  protocol: "Invalid Codex response.",
  timeout: "Codex request timed out.",
  exited: "Codex stopped unexpectedly.",
  closed: "Codex session closed.",
  busy: "A turn is already running.",
  interaction: "Codex requested an unsupported approval or interaction.",
  request: "Codex rejected the request.",
  execution: "Codex reported a failed turn.",
  observer: "Execution observer failed.",
};

export class CodexError extends Error {
  readonly code: keyof typeof messages;
  readonly requestCode?: number;
  constructor(code: keyof typeof messages, requestCode?: number) {
    super(messages[code]);
    this.code = code;
    if (requestCode !== undefined) this.requestCode = requestCode;
  }
}

export type Outcome =
  | { status: "completed" | "interrupted" }
  | { status: "failed"; error: CodexError };
type Identity = { threadId: string; turnId: string };
export type ExecutionResult = Identity &
  Outcome & { output: string; workspace: WorkspaceContext };
export type ExecutionEvent = Identity &
  (
    | { type: "started" }
    | { type: "text"; itemId: string; delta: string }
    | { type: "message"; itemId: string; text: string }
    | {
        type: "usage";
        inputTokens: number;
        outputTokens: number;
        totalTokens: number;
      }
    | ({ itemId: string; stage: "started" | "completed"; status: string } & (
        | { type: "command"; exitCode: number | null }
        | { type: "tool"; name: string }
        | { type: "files"; paths: string[] }
      ))
    | ({ type: "finished" } & Outcome)
  );

export interface CodexSession {
  readonly reference: SessionReference;
  run(
    prompt: string,
    observe?: (event: ExecutionEvent) => void,
  ): Promise<ExecutionResult>;
  interrupt(): Promise<void>;
  close(): Promise<void>;
}
