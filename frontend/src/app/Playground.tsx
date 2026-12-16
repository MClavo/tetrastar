import type { ReactNode } from "react";
import {
  Asterisk,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  Copy,
  Info,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Separator } from "@/shared/components/ui/separator";
import { Switch } from "@/shared/components/ui/switch";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";

const swatches = [
  ["Background", "bg-background"],
  ["Card", "bg-card"],
  ["Popover", "bg-popover"],
  ["Border", "bg-border"],
  ["Accent", "bg-accent"],
  ["Primary", "bg-primary"],
  ["Foreground", "bg-foreground"],
  ["Muted text", "bg-muted-foreground"],
  ["Input", "bg-input"],
  ["Ring", "bg-ring"],
  ["Success", "bg-success"],
  ["Warning", "bg-warning"],
  ["Destructive", "bg-destructive"],
  ["Info", "bg-info"],
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 p-5">
      <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Foundations() {
  return (
    <div>
      <Section title="Typography">
        <div className="space-y-2">
          <p className="text-xl font-semibold tracking-tight">Geist Variable</p>
          <p className="font-medium">Interface label</p>
          <p className="text-muted-foreground">
            Supporting text and descriptions
          </p>
          <code className="block font-mono text-xs text-primary">
            sample_id = "a7f2"
          </code>
        </div>
      </Section>
      <Separator />
      <Section title="Semantic colors">
        <ul className="grid grid-cols-2 gap-3">
          {swatches.map(([name, color]) => (
            <li key={name} className="flex items-center gap-2">
              <span
                className={`h-6 w-9 rounded-md border border-foreground/15 ${color}`}
              />
              {name}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function Actions() {
  return (
    <div>
      <Section title="Buttons">
        <div className="flex flex-wrap gap-2">
          <Button>
            <Plus />
            Primary
          </Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="link">Link</Button>
          <Button variant="destructive">
            <Trash2 />
            Delete
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs" variant="outline">
            XS
          </Button>
          <Button size="sm" variant="outline">
            Small
          </Button>
          <Button variant="outline">Default</Button>
          <Button size="lg" variant="outline">
            Large
          </Button>
        </div>
        <Button disabled>Disabled</Button>
      </Section>
      <Separator />
      <Section title="Overlays">
        <div className="flex flex-wrap gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" />}>
              Actions <ChevronDown />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-40">
              <DropdownMenuItem>
                <Copy />
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem disabled>Rename</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Dialog>
            <DialogTrigger render={<Button variant="outline" />}>
              Open dialog
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete sample?</DialogTitle>
                <DialogDescription>
                  This preview closes without changing any data.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>
                  Cancel
                </DialogClose>
                <DialogClose render={<Button variant="destructive" />}>
                  Delete
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Tooltip>
            <TooltipTrigger
              aria-describedby="help-description"
              render={<Button aria-label="Help" size="icon" variant="ghost" />}
            >
              <CircleHelp />
            </TooltipTrigger>
            <TooltipContent id="help-description">
              Hover or focus to show a tooltip
            </TooltipContent>
          </Tooltip>
        </div>
      </Section>
      <Separator />
      <Section title="Tabs">
        <Tabs defaultValue="preview">
          <TabsList activateOnFocus aria-label="Example views">
            <TabsTrigger value="preview">Preview</TabsTrigger>
            <TabsTrigger value="code">Code</TabsTrigger>
            <TabsTrigger value="history" disabled>
              History
            </TabsTrigger>
          </TabsList>
          <TabsContent value="preview" className="text-muted-foreground">
            Use the arrow keys to switch tabs.
          </TabsContent>
          <TabsContent value="code">
            <code>&lt;TabsTrigger /&gt;</code>
          </TabsContent>
        </Tabs>
      </Section>
    </div>
  );
}

function Fields() {
  return (
    <div>
      <Section title="Form controls">
        <div className="grid gap-2">
          <Label htmlFor="name">Name</Label>
          <Input id="name" defaultValue="Example" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="density">Density</Label>
          <Select defaultValue="Compact">
            <SelectTrigger id="density" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Compact">Compact</SelectItem>
              <SelectItem value="Comfortable">Comfortable</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="notes">Notes</Label>
          <Textarea id="notes" placeholder="Add a description…" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="key">Identifier</Label>
          <Input
            id="key"
            aria-invalid="true"
            aria-describedby="error"
            defaultValue="sample id"
            className="font-mono"
          />
          <p id="error" className="text-xs text-destructive">
            Spaces are not allowed.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Label>
            <Checkbox defaultChecked /> Show hints
          </Label>
          <Label>
            <Switch defaultChecked /> Auto focus
          </Label>
        </div>
      </Section>
      <Separator />
      <Section title="Status">
        <div className="flex flex-wrap gap-2">
          <Badge variant="success">
            <CheckCircle2 />
            Success
          </Badge>
          <Badge variant="warning">
            <TriangleAlert />
            Warning
          </Badge>
          <Badge variant="destructive">
            <CircleAlert />
            Error
          </Badge>
          <Badge variant="info">
            <Info />
            Info
          </Badge>
        </div>
      </Section>
    </div>
  );
}

export function Playground() {
  return (
    <TooltipProvider delay={300}>
      <main className="mx-auto max-w-6xl px-5 py-6 lg:py-8">
        <header className="mb-5 flex items-center gap-2">
          <Asterisk className="size-6 text-primary" />
          <span className="font-semibold">Tetrastar</span>
          <span className="text-muted-foreground">/</span>
          <h1 className="font-medium">UI playground</h1>
          <Badge variant="outline" className="ml-auto">
            Development
          </Badge>
        </header>
        <div className="grid divide-y rounded-lg border bg-card text-card-foreground lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          <Foundations />
          <Actions />
          <Fields />
        </div>
      </main>
    </TooltipProvider>
  );
}
