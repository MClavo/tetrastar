import { useRef, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { IconButton } from "@/shared/components/ui/icon-button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import type { Variable } from "./domain/blueprint";
import { variableError } from "./domain/templates";
import { saveVariable, removeVariable } from "./state";

type Props = { id: string; variables: readonly Variable[] };

export function Variables({ id, variables }: Props) {
  const [editing, setEditing] = useState<Variable | "new" | null>(null);
  const add = useRef<HTMLButtonElement>(null);
  function close() {
    setEditing(null);
    requestAnimationFrame(() => add.current?.focus());
  }
  return (
    <section className="space-y-2 border-t pt-4">
      <h4 className="font-medium">Input variables</h4>
      {editing ? (
        <VariableForm
          id={id}
          variables={variables}
          original={editing === "new" ? undefined : editing}
          close={close}
        />
      ) : (
        <>
          {variables.map((variable) => (
            <div
              key={variable.name}
              className="flex items-center gap-1 rounded-lg bg-muted py-1.5 pr-1 pl-2.5"
            >
              <div className="min-w-0 flex-1">
                <code className="block wrap-anywhere text-xs">
                  {variable.name}
                </code>
                <div className="text-xs text-muted-foreground">
                  {variable.required ? "Required" : "Optional"}
                  {variable.defaultValue !== undefined ? " · Default set" : ""}
                </div>
              </div>
              <IconButton
                label={"Edit " + variable.name}
                onClick={() => setEditing(variable)}
              >
                <Pencil />
              </IconButton>
              <IconButton
                label={"Remove " + variable.name}
                className="text-muted-foreground hover:text-destructive"
                onClick={() => {
                  removeVariable(id, variable.name);
                  add.current?.focus();
                }}
              >
                <Trash2 />
              </IconButton>
            </div>
          ))}
          <Button
            ref={add}
            className="w-full"
            variant="outline"
            onClick={() => setEditing("new")}
          >
            <Plus />
            Add variable
          </Button>
        </>
      )}
    </section>
  );
}

function VariableForm({
  id,
  variables,
  original,
  close,
}: Props & { original: Variable | undefined; close: () => void }) {
  const [name, setName] = useState(original?.name ?? "");
  const [required, setRequired] = useState(original?.required ?? false);
  const [hasDefault, setHasDefault] = useState(
    original?.defaultValue !== undefined,
  );
  const [description, setDescription] = useState(original?.description ?? "");
  const [defaultValue, setDefaultValue] = useState(
    original?.defaultValue ?? "",
  );
  const error = variableError(variables, name, original?.name);
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (error) return;

        saveVariable(
          id,
          {
            name,
            required,
            description,
            ...(hasDefault ? { defaultValue } : {}),
          },
          original?.name,
        );
        close();
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="variable-name">Variable name</Label>
        <Input
          autoFocus
          id="variable-name"
          value={name}
          placeholder="task"
          onChange={(event) => setName(event.target.value)}
          aria-invalid={!!name && !!error}
          aria-describedby={error ? "name-error" : undefined}
        />
        {error && (
          <p
            id="name-error"
            aria-live="polite"
            className={
              name ? "text-xs text-warning" : "text-xs text-muted-foreground"
            }
          >
            {error}
          </p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="description">Description</Label>
        <Textarea
          id="description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <Label>
        <Checkbox checked={required} onCheckedChange={setRequired} />
        Required
      </Label>
      <Label>
        <Checkbox checked={hasDefault} onCheckedChange={setHasDefault} />
        Use default value
      </Label>
      {hasDefault && (
        <Textarea
          aria-label="Default value"
          value={defaultValue}
          onChange={(event) => setDefaultValue(event.target.value)}
        />
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" disabled={!!error}>
          Save variable
        </Button>
      </div>
    </form>
  );
}
