import { useEffect, useState } from "react";
import { ListChecks, Play } from "lucide-react";
import type { Variable } from "@tetrastar/blueprints";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  ExecutionError,
  type ExecutionIssue,
  type NodeStatus,
  type Version,
} from "./api/executions";
import {
  pollExecution,
  retryExecution,
  startExecution,
  useRun,
  useSnapshot,
  useStarting,
  useSynchronization,
} from "./state";

const badges = {
  pending: { label: "Pending", variant: "secondary" },
  running: { label: "Running", variant: "info" },
  completed: { label: "Completed", variant: "success" },
  failed: { label: "Failed", variant: "destructive" },
  cancelled: { label: "Cancelled", variant: "warning" },
  skipped: { label: "Skipped", variant: "secondary" },
} as const;

export function RunStatus({ status }: { status: NodeStatus }) {
  const { label, variant } = badges[status];
  return <Badge variant={variant}>{label}</Badge>;
}

function RunDetails() {
  const run = useRun();
  const snapshot = useSnapshot();
  const synchronization = useSynchronization();
  if (!run) return null;
  const failedNode = snapshot?.nodes.find(
    (node) => node.id === snapshot.failure?.nodeId,
  );
  return (
    <>
      <DialogHeader>
        <DialogTitle>Execution</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {run.blueprintName || "Untitled blueprint"}
          {snapshot && ` · Revision ${snapshot.blueprint.revision}`}
          {" · "}
          {run.workspaceName}
        </DialogDescription>
      </DialogHeader>
      {synchronization === "paused" && (
        <div className="flex items-center justify-between gap-2">
          <p role="alert" className="text-warning">
            Could not refresh execution status.
          </p>
          <Button variant="outline" onClick={retryExecution}>
            Retry status
          </Button>
        </div>
      )}
      {synchronization === "missing" && (
        <p role="alert" className="text-warning">
          Execution is no longer available.
        </p>
      )}
      {snapshot ? (
        <div className="grid min-w-0 gap-4">
          <div role="status" aria-label="Execution status">
            <RunStatus status={snapshot.status} />
          </div>
          <ol aria-label="Node progress" className="divide-y rounded-lg border">
            {snapshot.nodes.map((node) => (
              <li
                key={node.id}
                className="flex items-center justify-between gap-2 px-3 py-2"
              >
                <span className="min-w-0 wrap-anywhere">
                  {node.type}{" "}
                  <span className="text-xs text-muted-foreground">
                    {node.referenceKey}
                  </span>
                </span>
                <RunStatus status={node.status} />
              </li>
            ))}
          </ol>
          {snapshot.status === "completed" && (
            <section aria-label="Final output" className="grid gap-1">
              <h3 className="font-medium">Final output</h3>
              {snapshot.output ? (
                <pre
                  className="max-h-64 overflow-auto rounded-md border bg-muted p-3 text-xs wrap-anywhere whitespace-pre-wrap"
                  tabIndex={0}
                >
                  {snapshot.output}
                </pre>
              ) : (
                <p className="text-muted-foreground">The output is empty.</p>
              )}
            </section>
          )}
          {snapshot.failure && (
            <p role="alert" className="text-destructive">
              {failedNode
                ? `${failedNode.type} (${failedNode.referenceKey}). `
                : ""}
              {snapshot.failure.message}
            </p>
          )}
        </div>
      ) : (
        synchronization === "polling" && <p role="status">Loading execution…</p>
      )}
      <DialogFooter showCloseButton />
    </>
  );
}

function issueMessage(issue: ExecutionIssue, name?: string) {
  switch (issue.code) {
    case "input_count":
      return "Add exactly one Input node.";
    case "output_count":
      return "Add exactly one Output node.";
    case "incomplete_chain":
    case "disconnected_nodes":
      return "Connect every node in one chain from Input to Output.";
    case "blank_prompt":
      return `Enter a prompt for ${name}.`;
    case "blank_template":
      return `Enter an output template for ${name}.`;
    case "invalid_reference":
      return `${name}. ${issue.message ?? "Check template references."}`;
    case "blank_required":
    case "missing_required":
      return "Enter a nonblank value.";
    case "invalid_value":
      return "Enter a text value.";
    case "unknown_input":
      return "This variable is absent from the saved Input node.";
    default:
      return "Check the saved blueprint and its inputs.";
  }
}

type RunControlsProps = {
  saved: Version | null;
  dirty: boolean;
  documentPending: boolean;
  blueprintName: string;
  variables: readonly Variable[];
  nodeNames: ReadonlyMap<string, string>;
  workspace?: (Version & { name: string; rootPath: string }) | undefined;
  readRunnableBlueprint: () => Version | null;
  saveDocument: () => Promise<boolean>;
};

function RunForm({
  saved,
  blueprintName,
  variables,
  nodeNames,
  workspace,
  readRunnableBlueprint,
  onStarted,
}: Pick<
  RunControlsProps,
  | "blueprintName"
  | "variables"
  | "nodeNames"
  | "workspace"
  | "readRunnableBlueprint"
> & { saved: Version; onStarted: () => void }) {
  const starting = useStarting();
  const [values, setValues] = useState(
    () =>
      new Map(variables.map((item) => [item.name, item.defaultValue ?? ""])),
  );
  const [error, setError] = useState("");
  const [issues, setIssues] = useState<readonly ExecutionIssue[]>([]);
  async function submit() {
    if (!workspace || starting) return;
    const current = readRunnableBlueprint();
    if (current?.id !== saved.id || current.revision !== saved.revision) {
      setError("The blueprint changed. Close this dialog and reopen Run.");
      return;
    }
    const blanks = variables.filter(
      ({ name, required }) => required && !values.get(name)?.trim(),
    );
    if (blanks.length) {
      setError("Check the required inputs.");
      setIssues(
        blanks.map(({ name }) => ({ code: "blank_required", variable: name })),
      );
      return;
    }
    setError("");
    setIssues([]);
    try {
      await startExecution(
        {
          blueprintId: saved.id,
          blueprintRevision: saved.revision,
          workspaceId: workspace.id,
          workspaceRevision: workspace.revision,
          inputs: Array.from(values, ([name, value]) => ({ name, value })),
        },
        blueprintName,
        workspace.name,
      );
      onStarted();
    } catch (reason) {
      if (reason instanceof ExecutionError) {
        setError(reason.message);
        setIssues(reason.issues);
      } else {
        setError(
          "Could not confirm the start. Check the backend before trying again.",
        );
      }
    }
  }

  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit().catch(console.error);
      }}
    >
      <DialogHeader>
        <DialogTitle>Run blueprint</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {blueprintName || "Untitled blueprint"} · Revision {saved.revision}
        </DialogDescription>
      </DialogHeader>
      {workspace ? (
        <div className="grid gap-1 wrap-anywhere">
          <p>
            <span className="font-medium">Workspace</span> · {workspace.name}
          </p>
          <p className="font-mono text-xs text-muted-foreground">
            {workspace.rootPath}
          </p>
        </div>
      ) : (
        <p className="text-warning">
          Select an available workspace from the editor header. Use Add
          workspace there to register a folder.
        </p>
      )}
      {variables.map(({ name, required, description }, index) => {
        const problem = issues.find((issue) => issue.variable === name);
        const id = "run-input-" + index;
        const describedBy = [
          description.trim() ? id + "-description" : "",
          problem ? id + "-error" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <div className="grid gap-1.5" key={name}>
            <Label htmlFor={id} className="wrap-anywhere">
              {name}
              {required && (
                <span className="text-xs text-muted-foreground">Required</span>
              )}
            </Label>
            <Textarea
              id={id}
              value={values.get(name) ?? ""}
              aria-required={required}
              aria-invalid={!!problem}
              aria-describedby={describedBy || undefined}
              disabled={starting}
              onChange={(event) => {
                const value = event.target.value;
                setValues((previous) => new Map(previous).set(name, value));
                setIssues((previous) =>
                  previous.filter((issue) => issue.variable !== name),
                );
              }}
            />
            {description.trim() && (
              <p
                id={id + "-description"}
                className="text-xs wrap-anywhere text-muted-foreground"
              >
                {description}
              </p>
            )}
            {problem && (
              <p id={id + "-error"} className="text-xs text-destructive">
                {issueMessage(problem)}
              </p>
            )}
          </div>
        );
      })}
      {error && (
        <div role="alert" className="grid gap-1 text-warning">
          <p>{error}</p>
          {issues
            .filter(
              ({ variable }) =>
                !variables.some(({ name }) => name === variable),
            )
            .map((issue, index) => (
              <p key={index}>
                {issueMessage(
                  issue,
                  issue.nodeId && (nodeNames.get(issue.nodeId) ?? issue.nodeId),
                )}
              </p>
            ))}
        </div>
      )}
      <DialogFooter>
        <Button type="submit" disabled={starting || !workspace}>
          {starting ? "Starting…" : "Start execution"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function RunControls(props: RunControlsProps) {
  const { saved, dirty, documentPending, saveDocument } = props;
  const starting = useStarting();
  const run = useRun();
  const synchronization = useSynchronization();
  const [panel, setPanel] = useState<"save" | "form" | "details" | null>(null);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    return run && synchronization === "polling"
      ? pollExecution(run.id)
      : undefined;
  }, [run, synchronization]);

  const tracking =
    run && (synchronization === "polling" || synchronization === "paused");
  async function saveAndContinue() {
    setSaveError("");
    try {
      if (await saveDocument()) setPanel("form");
      else
        setSaveError(
          "The blueprint changed during the save. Save the current version to continue.",
        );
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Could not save the blueprint.",
      );
    }
  }

  return (
    <>
      <Button
        size="sm"
        variant={tracking ? "secondary" : "outline"}
        disabled={starting || (!tracking && documentPending)}
        onClick={() => {
          setSaveError("");
          setPanel(tracking ? "details" : saved && !dirty ? "form" : "save");
        }}
      >
        <Play /> {tracking ? "View run" : "Run"}
      </Button>
      {run && !tracking && (
        <Button
          size="sm"
          variant="ghost"
          aria-label="View run"
          title="View run"
          className="max-lg:w-8 max-lg:px-0"
          onClick={() => setPanel("details")}
        >
          <ListChecks className="lg:hidden" />
          <span className="hidden lg:inline">View run</span>
        </Button>
      )}
      <Dialog
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open && !starting && !(panel === "save" && documentPending))
            setPanel(null);
        }}
      >
        <DialogContent
          className="max-h-[85vh] overflow-y-auto"
          showCloseButton={!starting && !(panel === "save" && documentPending)}
        >
          {panel === "save" && (
            <>
              <DialogHeader>
                <DialogTitle>Save before running</DialogTitle>
                <DialogDescription>
                  Save the blueprint to run this version.
                </DialogDescription>
              </DialogHeader>
              {saveError && (
                <p role="alert" className="text-warning">
                  {saveError}
                </p>
              )}
              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={documentPending}
                  onClick={() => setPanel(null)}
                >
                  Cancel
                </Button>
                <Button
                  disabled={documentPending}
                  onClick={() => {
                    saveAndContinue().catch(console.error);
                  }}
                >
                  {documentPending ? "Saving…" : "Save and continue"}
                </Button>
              </DialogFooter>
            </>
          )}
          {panel === "form" && saved && (
            <RunForm
              {...props}
              saved={saved}
              key={saved.id + "/" + saved.revision}
              onStarted={() => setPanel("details")}
            />
          )}
          {panel === "details" && <RunDetails />}
        </DialogContent>
      </Dialog>
    </>
  );
}
