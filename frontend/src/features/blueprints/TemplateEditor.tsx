import { useRef } from "react";
import { Braces } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
} from "@/shared/components/ui/dropdown-menu";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import { validateTemplate, type ReferenceGroup } from "@tetrastar/blueprints";

// Textareas use one code unit for a CRLF pair. The stored text keeps both.
function storedOffset(value: string, offset: number) {
  for (
    let newline = value.indexOf("\r\n");
    newline !== -1 && newline < offset;
    newline = value.indexOf("\r\n", newline + 2)
  )
    offset++;
  return offset;
}

export function TemplateEditor({
  label,
  value,
  onChange,
  groups,
  labels,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  groups: ReferenceGroup[];
  labels: ReadonlyMap<string, string>;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const errors = validateTemplate(value, groups);
  function insert(key: string) {
    const area = field.current;
    if (!area) return;
    const token = "{{" + key + "}}";
    const caret = area.selectionStart + token.length;
    const start = storedOffset(value, area.selectionStart);
    const end = storedOffset(value, area.selectionEnd);
    onChange(value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(caret, caret);
    });
  }
  return (
    <div className="space-y-2">
      <Label htmlFor="template">{label}</Label>
      <Textarea
        ref={field}
        id="template"
        className="min-h-40 max-h-[42svh] resize-y leading-5"
        placeholder={
          label === "Prompt"
            ? "Describe the task for Codex…"
            : "Describe the result to return…"
        }
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={errors.length > 0}
        aria-describedby={errors.length ? "template-errors" : undefined}
      />
      <div
        id="template-errors"
        aria-live="polite"
        className="space-y-1 text-xs wrap-anywhere text-warning"
      >
        {errors.map((error) => (
          <p key={error}>{error}</p>
        ))}
      </div>
      {groups.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button className="w-full" variant="outline" />}
          >
            <Braces />
            Insert reference
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {groups.map((group) => (
              <DropdownMenuGroup key={group.id}>
                <DropdownMenuLabel className="truncate">
                  {labels.get(group.id)}
                </DropdownMenuLabel>
                {group.references.map((key) => (
                  <DropdownMenuItem key={key} onClick={() => insert(key)}>
                    <code className="text-xs wrap-anywhere">{key}</code>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <p className="text-xs text-muted-foreground">
          Connect a preceding Codex or an Input with variables to insert
          references.
        </p>
      )}
    </div>
  );
}
