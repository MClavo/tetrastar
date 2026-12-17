import { useEffect, useState } from "react";
import { FilePlus2, FolderOpen, Save, Trash2 } from "lucide-react";
import type { BlueprintMetadata } from "@tetrastar/blueprints";
import { Button } from "@/shared/components/ui/button";
import { IconButton } from "@/shared/components/ui/icon-button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/shared/components/ui/dialog";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/shared/components/ui/tooltip";
import { DocumentError, listDocuments } from "./api/documents";
import {
  useDirty,
  usePending,
  useSavedId,
  saveDocument,
  switchDocument,
  deleteDocument,
} from "./state";

type Panel =
  | { kind: "library" }
  | { kind: "changes"; target: BlueprintMetadata | null }
  | { kind: "delete"; target: BlueprintMetadata }
  | { kind: "error"; message: string };

function message(error: unknown) {
  return error instanceof DocumentError
    ? error.message
    : "Could not confirm the operation. Check the backend and the saved blueprint list before retrying.";
}

function Library({
  open,
  remove,
}: {
  open: (target: BlueprintMetadata) => void;
  remove: (target: BlueprintMetadata) => void;
}) {
  const active = useSavedId();
  const pending = usePending();
  const [listing, setListing] =
    useState<Awaited<ReturnType<typeof listDocuments>>>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let live = true;
    listDocuments()
      .then((data) => {
        if (live) setListing(data);
      })
      .catch((reason: unknown) => {
        if (live) setError(message(reason));
      });
    return () => {
      live = false;
    };
  }, []);
  const items = listing?.items;
  const unavailable = listing?.unavailable ?? 0;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Saved blueprints</DialogTitle>
        <DialogDescription>
          Open a local blueprint. Last updated first.
        </DialogDescription>
      </DialogHeader>
      <div className="-mx-1 max-h-[60vh] min-w-0 overflow-y-auto p-1">
        {unavailable > 0 && (
          <p role="status" className="mb-2 text-warning">
            {unavailable === 1
              ? "1 blueprint could not be listed."
              : `${unavailable} blueprints could not be listed.`}{" "}
            Their metadata is invalid or uses an unsupported version.
          </p>
        )}
        {error ? (
          <p role="alert" className="text-warning">
            {error}
          </p>
        ) : !items ? (
          <p>Loading blueprints…</p>
        ) : !items.length ? (
          <p>
            {unavailable
              ? "No blueprints available."
              : "No saved blueprints yet."}
          </p>
        ) : (
          items.map((item) => {
            const name = item.name.trim() || "Untitled blueprint";
            return (
              <div
                key={item.id}
                className="flex items-center gap-1 border-b last:border-0"
              >
                <Button
                  variant="ghost"
                  disabled={!!pending}
                  aria-label={"Open " + name}
                  className="h-auto min-w-0 flex-1 flex-col items-start gap-0 py-2"
                  onClick={() => open(item)}
                >
                  <span className="max-w-full truncate" title={name}>
                    {name}
                  </span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {item.id === active ? "Current · " : ""}
                    {new Date(item.updatedAt).toLocaleString()} · Revision{" "}
                    {item.revision}
                  </span>
                </Button>
                <IconButton
                  label={"Delete " + name}
                  disabled={!!pending}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => remove(item)}
                >
                  <Trash2 />
                </IconButton>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}

export function DocumentControls() {
  const dirty = useDirty();
  const active = useSavedId();
  const pending = usePending();
  const [panel, setPanel] = useState<Panel | null>(null);
  const canSave = !pending && (!active || dirty);
  function fail(error: unknown) {
    setPanel({ kind: "error", message: message(error) });
  }
  function save() {
    saveDocument().catch(fail);
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== "s" ||
        event.altKey ||
        event.shiftKey
      )
        return;
      event.preventDefault();
      if (!panel && canSave && !event.repeat) saveDocument().catch(fail);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [panel, canSave]);
  useEffect(() => {
    if (!dirty && pending !== "Saving") return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, pending]);

  function transition(
    target: BlueprintMetadata | null,
    decision?: "save" | "discard",
  ) {
    if (dirty && !decision) {
      setPanel({ kind: "changes", target });
      return;
    }
    switchDocument(target?.id ?? null, decision)
      .then((done) => {
        if (done) setPanel(null);
        else setPanel({ kind: "changes", target });
      })
      .catch(fail);
  }
  const status = pending
    ? pending + "…"
    : active
      ? dirty
        ? "Unsaved changes"
        : "Saved"
      : "In-memory draft";
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={<span tabIndex={0} />}
          className="flex items-center gap-1.5 rounded-md px-2 text-xs focus-visible:outline-2"
          aria-live="polite"
        >
          <span
            className={`size-1.5 rounded-full ${pending ? "bg-info" : dirty ? "bg-warning" : active ? "bg-success" : "bg-muted-foreground"}`}
          />
          {status}
        </TooltipTrigger>
        <TooltipContent>
          {!active
            ? "Unsaved. Reloading or closing this tab clears your draft."
            : dirty
              ? "Save to keep your changes."
              : "Saved locally."}
        </TooltipContent>
      </Tooltip>
      <IconButton
        label="New blueprint"
        disabled={!!pending}
        onClick={() => transition(null)}
      >
        <FilePlus2 />
      </IconButton>
      <Button
        size="sm"
        variant="ghost"
        disabled={!!pending}
        onClick={() => setPanel({ kind: "library" })}
      >
        <FolderOpen />
        Blueprints
      </Button>
      <Button
        size="sm"
        variant="secondary"
        disabled={!canSave}
        onClick={save}
        aria-keyshortcuts="Control+S Meta+S"
        title="Save (Ctrl+S or ⌘S)"
      >
        <Save />
        Save
      </Button>
      <Dialog
        open={!!panel}
        onOpenChange={(open) => {
          if (!open && !pending) setPanel(null);
        }}
      >
        <DialogContent className="sm:max-w-md" showCloseButton={!pending}>
          {panel?.kind === "library" && (
            <Library
              open={transition}
              remove={(target) => setPanel({ kind: "delete", target })}
            />
          )}
          {panel?.kind === "changes" && (
            <>
              <DialogHeader>
                <DialogTitle>Save changes?</DialogTitle>
                <DialogDescription className="max-h-[45vh] overflow-y-auto wrap-anywhere">
                  You have unsaved changes. Save before{" "}
                  {panel.target
                    ? "opening “" +
                      (panel.target.name.trim() || "Untitled blueprint") +
                      "”"
                    : "starting a new blueprint"}
                  ?
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  disabled={!!pending}
                  variant="outline"
                  onClick={() => setPanel(null)}
                >
                  Cancel
                </Button>
                <Button
                  disabled={!!pending}
                  variant="ghost"
                  onClick={() => transition(panel.target, "discard")}
                >
                  Discard
                </Button>
                <Button
                  disabled={!!pending}
                  onClick={() => transition(panel.target, "save")}
                >
                  Save
                </Button>
              </DialogFooter>
            </>
          )}
          {panel?.kind === "delete" && (
            <>
              <DialogHeader>
                <DialogTitle>Delete blueprint?</DialogTitle>
                <DialogDescription className="max-h-[45vh] overflow-y-auto wrap-anywhere">
                  Permanently delete “
                  {panel.target.name.trim() || "Untitled blueprint"}” from local
                  storage?{" "}
                  {active === panel.target.id && dirty
                    ? "This also discards your unsaved changes."
                    : ""}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  disabled={!!pending}
                  variant="outline"
                  onClick={() => setPanel({ kind: "library" })}
                >
                  Cancel
                </Button>
                <Button
                  disabled={!!pending}
                  variant="destructive"
                  onClick={() => {
                    deleteDocument(panel.target)
                      .then((done) => {
                        if (done) setPanel({ kind: "library" });
                      })
                      .catch(fail);
                  }}
                >
                  Delete
                </Button>
              </DialogFooter>
            </>
          )}
          {panel?.kind === "error" && (
            <>
              <DialogHeader>
                <DialogTitle>Blueprint operation failed</DialogTitle>
                <DialogDescription role="alert">
                  {panel.message} Your draft is still open.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button onClick={() => setPanel(null)}>Back to editor</Button>
              </DialogFooter>
            </>
          )}
          {pending && <p aria-live="polite">{status}</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}
