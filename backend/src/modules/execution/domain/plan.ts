import {
  availableReferences,
  parseDefinition,
  validateTemplate,
  type BlueprintNode,
  type Variable,
} from "@tetrastar/blueprints";

type NodeIdentity = Readonly<Pick<BlueprintNode, "id" | "referenceKey">>;
type PlannedInput = NodeIdentity &
  Readonly<{ type: "Input"; variables: readonly Variable[] }>;
type PlannedCodex = NodeIdentity & Readonly<{ type: "Codex"; prompt: string }>;
type PlannedOutput = NodeIdentity &
  Readonly<{ type: "Output"; template: string }>;

export type PlannedNode = PlannedInput | PlannedCodex | PlannedOutput;
export type ExecutionPlan = Readonly<{
  nodes: readonly [PlannedInput, ...PlannedCodex[], PlannedOutput];
}>;

type ReadinessIssue =
  | { code: "input_count" | "output_count"; count: number }
  | { code: "incomplete_chain" | "disconnected_nodes" }
  | { code: "blank_prompt" | "blank_template"; nodeId: string }
  | { code: "invalid_reference"; nodeId: string; message: string };

export type PlanningFailure =
  | Readonly<{ code: "invalid_definition" }>
  | Readonly<{
      code: "not_ready";
      issues: readonly Readonly<ReadinessIssue>[];
    }>;

export type PlanningResult =
  | Readonly<{ ok: true; plan: ExecutionPlan }>
  | Readonly<{ ok: false; failure: PlanningFailure }>;

function notReady(...issues: ReadinessIssue[]): PlanningResult {
  return { ok: false, failure: { code: "not_ready", issues } };
}

export function buildExecutionPlan(definition: unknown): PlanningResult {
  let graph;
  try {
    graph = parseDefinition(definition);
  } catch {
    return { ok: false, failure: { code: "invalid_definition" } };
  }

  const nodes = Object.values(graph.nodes);
  const inputs = nodes.filter((node) => node.type === "Input");
  const outputs = nodes.filter((node) => node.type === "Output");
  const [input] = inputs;
  const [output] = outputs;
  const issues: ReadinessIssue[] = [];
  if (inputs.length !== 1)
    issues.push({ code: "input_count", count: inputs.length });
  if (outputs.length !== 1)
    issues.push({ code: "output_count", count: outputs.length });
  if (issues.length || !input || !output) return notReady(...issues);

  const next = new Map(
    graph.links.map(({ source, target }) => [source, target]),
  );
  const steps: PlannedCodex[] = [];
  let id = next.get(input.id);
  // Structural validation guarantees one successor at most and no cycles.
  while (id !== undefined && id !== output.id) {
    const node = graph.nodes[id];
    if (node?.type !== "Codex") return notReady({ code: "incomplete_chain" });
    steps.push(
      Object.freeze({
        id: node.id,
        referenceKey: node.referenceKey,
        type: node.type,
        prompt: node.prompt,
      }),
    );
    id = next.get(id);
  }
  if (id !== output.id) return notReady({ code: "incomplete_chain" });
  if (steps.length + 2 !== nodes.length)
    return notReady({ code: "disconnected_nodes" });

  for (const node of [...steps, output]) {
    const template = node.type === "Codex" ? node.prompt : node.template;
    if (template.trim() === "") {
      issues.push({
        code: node.type === "Codex" ? "blank_prompt" : "blank_template",
        nodeId: node.id,
      });
      continue;
    }
    for (const message of validateTemplate(
      template,
      availableReferences(graph, node.id),
    )) {
      issues.push({ code: "invalid_reference", nodeId: node.id, message });
    }
  }
  if (issues.length) return notReady(...issues);

  const plannedNodes: ExecutionPlan["nodes"] = Object.freeze([
    Object.freeze({
      id: input.id,
      referenceKey: input.referenceKey,
      type: input.type,
      variables: Object.freeze(
        input.variables.map((variable) => Object.freeze({ ...variable })),
      ),
    }),
    ...steps,
    Object.freeze({
      id: output.id,
      referenceKey: output.referenceKey,
      type: output.type,
      template: output.template,
    }),
  ]);

  return { ok: true, plan: Object.freeze({ nodes: plannedNodes }) };
}
