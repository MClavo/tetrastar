import { useEffect, useId, useReducer, useRef, useState } from "react";
import {
  Folder,
  FolderOpen,
  ChevronDown,
  Settings,
  Pencil,
  Trash2,
  RefreshCw,
  Plus,
  TriangleAlert,
} from "lucide-react";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  listWorkspaces,
  chooseDirectory,
  checkDirectory,
  saveWorkspace,
  deleteWorkspace,
  WorkspaceError,
  type Workspace,
} from "./api/workspaces";
import { registry, initialRegistry } from "./registry";

type Operation =
  { kind: "register" } | { kind: "edit" | "delete"; target: Workspace };

function WorkspaceForm({
  operation,
  pending,
  cancel,
  submit,
}: {
  operation: Operation;
  pending: boolean;
  cancel: () => void;
  submit: (draft: { name: string; rootPath: string }) => Promise<void>;
}) {
  const target = operation.kind === "register" ? undefined : operation.target;
  const [name, setName] = useState(target?.name ?? "");
  const [rootPath, setPath] = useState(target?.rootPath ?? "");
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState("");
  const deleting = operation.kind === "delete";
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || choosing) return;
        if (!deleting && (!name.trim() || !rootPath.trim())) {
          setError("Enter a display name and choose a project folder.");
          return;
        }
        setError("");
        submit({ name, rootPath }).catch((reason: unknown) =>
          setError(
            reason instanceof WorkspaceError
              ? reason.message
              : "Could not confirm the change. Check the backend and refresh the list before retrying.",
          ),
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {deleting
            ? "Delete workspace?"
            : target
              ? "Edit workspace"
              : "Register workspace"}
        </DialogTitle>
        <DialogDescription className="max-h-[35vh] overflow-auto wrap-anywhere">
          {deleting ? (
            <>
              Remove the registration for “{target?.name}” ({target?.rootPath})?
              Project files will not be deleted.
            </>
          ) : (
            "Choose a project folder using your system’s file explorer."
          )}
        </DialogDescription>
      </DialogHeader>
      {!deleting && (
        <>
          <div className="grid gap-2">
            <Label htmlFor="workspace-name">Display name</Label>
            <Input
              id="workspace-name"
              autoFocus
              required
              disabled={pending}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">Directory path</span>
              <Button
                type="button"
                variant="outline"
                disabled={pending || choosing}
                aria-describedby="workspace-path"
                onClick={() => {
                  setChoosing(true);
                  setError("");
                  chooseDirectory()
                    .then((path) => {
                      if (path !== null) setPath(path);
                    })
                    .finally(() => setChoosing(false))
                    .catch((reason: unknown) =>
                      setError(
                        reason instanceof WorkspaceError
                          ? reason.message
                          : "Could not choose a folder. Check the backend and try again.",
                      ),
                    );
                }}
              >
                <FolderOpen />
                {choosing ? "Waiting for folder…" : "Choose folder…"}
              </Button>
            </div>
            <p
              id="workspace-path"
              role="status"
              className="min-w-0 rounded-md border bg-muted px-2.5 py-2 font-mono text-xs wrap-anywhere"
            >
              {rootPath || "No folder selected"}
            </p>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-warning">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button
          type="button"
          autoFocus={deleting}
          variant="outline"
          disabled={pending}
          onClick={cancel}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={pending || choosing || (!deleting && !rootPath)}
          variant={deleting ? "destructive" : "default"}
        >
          {pending
            ? "Working…"
            : deleting
              ? "Delete"
              : target
                ? "Save changes"
                : "Register"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function WorkspaceControls() {
  const [state, dispatch] = useReducer(registry, initialRegistry);
  const [dialog, setDialog] = useState<Operation | { kind: "manage" } | null>(
    null,
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const menuHeading = useId();
  const [pending, setPending] = useState(false);
  const { generation, rows, selected, loading, failed } = state;
  const current = rows.find((row) => row.id === selected);
  const label = current?.name ?? "No workspace";
  const warning = failed || current?.status?.available === false;

  useEffect(() => {
    if (!generation) return;
    let live = true;
    listWorkspaces()
      .then((items) => {
        if (!live) return;
        dispatch({ type: "listed", generation, rows: items });
        for (const { id } of items) {
          checkDirectory(id)
            .catch(() => ({
              available: false as const,
              reason: "Status unknown. Refresh to retry.",
            }))
            .then((status) => {
              if (live) dispatch({ type: "checked", generation, id, status });
            })
            .catch(console.error);
        }
      })
      .catch(() => {
        if (live) dispatch({ type: "failed", generation });
      });
    return () => {
      live = false;
    };
  }, [generation]);

  const listMessage = loading ? (
    <p role="status" className="text-muted-foreground">
      Loading workspaces…
    </p>
  ) : failed ? (
    <p role="alert" className="text-warning">
      Could not load workspaces. Check the backend and refresh.
    </p>
  ) : !rows.length ? (
    <p className="text-muted-foreground">No workspaces registered yet.</p>
  ) : null;

  return (
    <>
      <DropdownMenu
        onOpenChange={(open) => {
          if (open) dispatch({ type: "refresh" });
        }}
      >
        <DropdownMenuTrigger
          ref={trigger}
          render={<Button size="sm" variant="ghost" />}
          aria-label={
            "Workspace: " + label + (warning ? " (check availability)" : "")
          }
          title={warning ? "Check workspace availability" : label}
        >
          {warning ? <TriangleAlert className="text-warning" /> : <Folder />}
          <span className="hidden max-w-36 truncate lg:block">{label}</span>
          <ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          aria-labelledby={menuHeading}
          align="end"
          sideOffset={8}
          className="w-80 max-w-[calc(100vw-2rem)] rounded-xl p-2.5"
        >
          <div
            id={menuHeading}
            className="px-1.5 pt-1 pb-2 text-xs font-medium text-muted-foreground uppercase"
          >
            Select workspace
          </div>
          {listMessage ? (
            <div className="px-2.5 py-2 text-sm">{listMessage}</div>
          ) : (
            <DropdownMenuRadioGroup value={selected} className="grid gap-1">
              {rows.map(({ id, name, rootPath, status }) => (
                <DropdownMenuRadioItem
                  key={id}
                  value={id}
                  label={name}
                  aria-label={name}
                  aria-describedby={"workspace-details-" + id}
                  disabled={!status?.available}
                  closeOnClick
                  onClick={() => dispatch({ type: "select", id })}
                  className="items-start gap-2.5 rounded-lg py-2.5 pl-2.5 data-checked:bg-primary/15 data-highlighted:ring-1 data-highlighted:ring-ring data-highlighted:ring-inset data-disabled:opacity-100 [&_[data-slot=dropdown-menu-radio-item-indicator]]:top-3 [&_[data-slot=dropdown-menu-radio-item-indicator]]:text-primary"
                >
                  <Folder className="mt-0.5 text-primary" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium" title={name}>
                      {name}
                    </span>
                    <span
                      id={"workspace-details-" + id}
                      className="block text-xs text-muted-foreground"
                    >
                      <span className="block truncate" title={rootPath}>
                        {rootPath}
                      </span>
                      {!status && <span className="block">Checking…</span>}
                      {status?.available === false && (
                        <span className="block text-warning">
                          {status.reason}
                        </span>
                      )}
                    </span>
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          )}
          <DropdownMenuSeparator className="mx-0 my-2" />
          <DropdownMenuItem
            className="gap-2.5 rounded-lg px-2.5 py-2.5"
            onClick={() => setDialog({ kind: "register" })}
          >
            <Plus />
            Add workspace
          </DropdownMenuItem>
          <DropdownMenuItem
            className="gap-2.5 rounded-lg px-2.5 py-2.5"
            onClick={() => setDialog({ kind: "manage" })}
          >
            <Settings />
            Manage workspaces
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setDialog(null);
        }}
      >
        <DialogContent
          className="max-h-[90vh] overflow-auto sm:max-w-lg"
          finalFocus={trigger}
          showCloseButton={!pending}
          onKeyDown={(event) => {
            if (
              (event.ctrlKey || event.metaKey) &&
              event.key.toLowerCase() === "s"
            ) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
        >
          {dialog?.kind === "manage" && (
            <>
              <DialogHeader>
                <DialogTitle>Manage workspaces</DialogTitle>
              </DialogHeader>
              <div className="-mx-1 max-h-[50vh] min-w-0 overflow-y-auto p-1">
                {listMessage ??
                  rows.map((row) => {
                    const { id, name, rootPath, status } = row;
                    return (
                      <div
                        key={id}
                        className="flex items-center gap-1 border-b last:border-0"
                      >
                        <div className="min-w-0 flex-1 py-2">
                          <p className="wrap-anywhere font-medium">{name}</p>
                          <p className="text-xs wrap-anywhere text-muted-foreground">
                            {rootPath}
                          </p>
                          <p
                            className={
                              status?.available === false
                                ? "text-xs text-warning"
                                : "text-xs text-muted-foreground"
                            }
                          >
                            {!status
                              ? "Checking…"
                              : status.available
                                ? "Available"
                                : status.reason}
                          </p>
                        </div>
                        <IconButton
                          label={"Edit " + name}
                          onClick={() =>
                            setDialog({ kind: "edit", target: row })
                          }
                        >
                          <Pencil />
                        </IconButton>
                        <IconButton
                          className="hover:text-destructive"
                          label={"Delete " + name}
                          onClick={() =>
                            setDialog({ kind: "delete", target: row })
                          }
                        >
                          <Trash2 />
                        </IconButton>
                      </div>
                    );
                  })}
              </div>
              <DialogFooter>
                <Button
                  autoFocus
                  variant="ghost"
                  className="mr-auto"
                  onClick={() => dispatch({ type: "refresh" })}
                >
                  <RefreshCw />
                  Refresh
                </Button>
                {current && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      dispatch({ type: "select", id: null });
                      setDialog(null);
                    }}
                  >
                    Clear selection
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
          {dialog && dialog.kind !== "manage" && (
            <WorkspaceForm
              operation={dialog}
              pending={pending}
              cancel={() =>
                setDialog(
                  dialog.kind === "register" ? null : { kind: "manage" },
                )
              }
              submit={async (draft) => {
                setPending(true);
                try {
                  if (dialog.kind === "delete") {
                    await deleteWorkspace(dialog.target);
                    dispatch({ type: "deleted", id: dialog.target.id });
                  } else {
                    const workspace = await saveWorkspace(
                      draft,
                      dialog.kind === "edit" ? dialog.target : undefined,
                    );
                    dispatch({ type: "saved", workspace });
                  }
                  setDialog(
                    dialog.kind === "register" ? null : { kind: "manage" },
                  );
                } finally {
                  setPending(false);
                }
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
