import {
  createNode,
  parseDefinition,
  type Variable,
} from "@tetrastar/blueprints";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  buildExecutionPlan,
  canTransitionExecution,
  canTransitionNode,
  validateExecutionInputs,
  type ExecutionContext,
  type ExecutionStatus,
  type NodeExecutionResult,
  type NodeExecutor,
  type NodeExecutionStatus,
  type PlannedNode,
} from "../src/modules/execution/index.ts";

function chain(variables: readonly Variable[] = []) {
  const nodes = {
    in: { ...createNode("in", "Input", 1), variables },
    first: { ...createNode("first", "Codex", 1), prompt: "  First prompt  " },
    second: {
      ...createNode("second", "Codex", 2),
      prompt: "{{codex_1.output}}",
    },
    out: { ...createNode("out", "Output", 1), template: "{{codex_2.output}}" },
  };
  return {
    nodes,
    links: [
      { id: "l1", source: "in", target: "first" },
      { id: "l2", source: "first", target: "second" },
      { id: "l3", source: "second", target: "out" },
    ],
    positions: Object.fromEntries(
      Object.keys(nodes).map((id) => [id, { x: 0, y: 0 }]),
    ),
    issued: { Input: 1, Output: 1, Codex: 2 },
  };
}

function direct(variables: readonly Variable[] = []) {
  const { nodes, issued } = chain(variables);
  return {
    nodes: { in: nodes.in, out: { ...nodes.out, template: "literal" } },
    positions: { in: { x: 0, y: 0 }, out: { x: 0, y: 0 } },
    issued,
    links: [{ id: "direct", source: "in", target: "out" }],
  };
}

function planFor(definition: unknown) {
  const result = buildExecutionPlan(definition);
  if (!result.ok) throw new Error(JSON.stringify(result.failure));
  return result.plan;
}

describe("execution planning", () => {
  it("accepts a structurally valid but empty draft only as a definition", () => {
    const draft = { ...direct(), nodes: {}, links: [], positions: {} };
    expect(parseDefinition(draft)).toEqual(draft);
    expect(buildExecutionPlan(draft)).toEqual({
      ok: false,
      failure: {
        code: "not_ready",
        issues: [
          { code: "input_count", count: 0 },
          { code: "output_count", count: 0 },
        ],
      },
    });
  });

  it("requires exactly one Input and one Output", () => {
    const draft = direct();
    const definition = {
      ...draft,
      nodes: {
        ...draft.nodes,
        extraIn: createNode("extraIn", "Input", 2),
        extraOut: createNode("extraOut", "Output", 2),
      },
      issued: { ...draft.issued, Input: 2, Output: 2 },
      positions: {
        ...draft.positions,
        extraIn: { x: 0, y: 0 },
        extraOut: { x: 0, y: 0 },
      },
    };
    expect(buildExecutionPlan(definition)).toEqual({
      ok: false,
      failure: {
        code: "not_ready",
        issues: [
          { code: "input_count", count: 2 },
          { code: "output_count", count: 2 },
        ],
      },
    });
  });

  it.each([
    { remove: "l2", code: "incomplete_chain" },
    { remove: "", code: "disconnected_nodes" },
  ])("rejects a structurally valid graph with $code", ({ remove, code }) => {
    const draft = chain();
    draft.links = remove
      ? draft.links.filter(({ id }) => id !== remove)
      : direct().links;
    expect(parseDefinition(draft)).toEqual(draft);
    expect(buildExecutionPlan(draft)).toEqual({
      ok: false,
      failure: { code: "not_ready", issues: [{ code }] },
    });
  });

  it.each([
    ["a branch", [{ id: "l4", source: "in", target: "out" }]],
    ["a merge", [{ id: "l4", source: "first", target: "out" }]],
    ["an unknown node", [{ id: "l4", source: "unknown", target: "out" }]],
    ["a duplicate ID", [{ id: "l2", source: "second", target: "out" }]],
    ["a cycle", [{ id: "l4", source: "second", target: "first" }]],
  ] as const)("reuses structural validation for %s", (kind, links) => {
    const draft = chain();
    if (kind === "a cycle")
      draft.links = draft.links.filter(({ id }) => id === "l2");
    if (kind === "a merge")
      draft.links = draft.links.filter(({ id }) => id !== "l2");
    if (kind === "a duplicate ID")
      draft.links = draft.links.filter(({ id }) => id !== "l3");
    expect(
      buildExecutionPlan({ ...draft, links: [...draft.links, ...links] }),
    ).toEqual({
      ok: false,
      failure: { code: "invalid_definition" },
    });
  });

  it("plans a direct connection and follows links through multiple Codex nodes", () => {
    expect(planFor(direct()).nodes.map(({ id }) => id)).toEqual(["in", "out"]);
    const draft = chain();
    const plan = planFor(draft);
    expect(plan.nodes.map(({ id }) => id)).toEqual([
      "in",
      "first",
      "second",
      "out",
    ]);
    expect(
      planFor({
        ...draft,
        nodes: {
          out: draft.nodes.out,
          second: draft.nodes.second,
          in: draft.nodes.in,
          first: draft.nodes.first,
        },
        links: draft.links.toReversed(),
        positions: { ...draft.positions, in: { x: 900, y: -8 } },
      }),
    ).toEqual(plan);
  });

  it("freezes detached configuration and omits editor data", () => {
    const variable = { name: "task", description: "", required: true };
    const draft = chain([variable]);
    const original = structuredClone(draft);
    const plan = planFor(draft);
    expect(draft).toEqual(original);
    expect(Object.isFrozen(plan)).toBe(true);
    expect(Object.isFrozen(plan.nodes)).toBe(true);
    expect(plan.nodes.every(Object.isFrozen)).toBe(true);
    expect(Object.isFrozen(plan.nodes[0].variables)).toBe(true);
    expect(Object.isFrozen(plan.nodes[0].variables[0])).toBe(true);
    expect(Reflect.set(draft.nodes.first, "prompt", "Edited")).toBe(true);
    expect(Reflect.set(variable, "required", false)).toBe(true);
    expect(plan.nodes[1]).toEqual({
      id: "first",
      referenceKey: "codex_1",
      type: "Codex",
      prompt: "  First prompt  ",
    });
    expect(plan.nodes[0].variables).toEqual(original.nodes.in.variables);
    expect(Object.keys(plan)).toEqual(["nodes"]);
  });

  it("plans a long chain of literal prompts with references at the end", () => {
    const draft = direct([{ name: "task", description: "", required: true }]);
    const stepCount = 512;
    const indices = Array.from({ length: stepCount }).keys();
    const steps = Array.from(indices, (index) => ({
      ...createNode(`step_${index + 1}`, "Codex", index + 1),
      prompt: "Literal prompt",
    }));
    draft.nodes.out.template = `{{input_1.task}} {{codex_1.output}} {{codex_${stepCount}.output}}`;
    const orderedNodes = [draft.nodes.in, ...steps, draft.nodes.out];
    const ids = orderedNodes.map(({ id }) => id);
    const plan = planFor({
      nodes: Object.fromEntries(orderedNodes.map((node) => [node.id, node])),
      links: ids.slice(1).map((target, index) => ({
        id: `link_${index + 1}`,
        source: ids[index],
        target,
      })),
      positions: Object.fromEntries(ids.map((id) => [id, { x: 0, y: 0 }])),
      issued: { ...draft.issued, Codex: stepCount },
    });

    expect(plan.nodes.map(({ id }) => id)).toEqual(ids);
    expect(plan.nodes.at(-1)).toMatchObject({
      template: draft.nodes.out.template,
    });
  });

  it("rejects blank content in execution order", () => {
    const draft = chain();
    draft.nodes.first.prompt = " \t";
    draft.nodes.second.prompt += " {{codex_2.output}}";
    draft.nodes.out.template = "";
    expect(buildExecutionPlan(draft)).toEqual({
      ok: false,
      failure: {
        code: "not_ready",
        issues: [
          { code: "blank_prompt", nodeId: "first" },
          {
            code: "invalid_reference",
            nodeId: "second",
            message: "Unresolved reference: {{codex_2.output}}",
          },
          { code: "blank_template", nodeId: "out" },
        ],
      },
    });
  });

  it("reuses reference validation for malformed, self, forward and undeclared references", () => {
    const draft = chain();
    draft.nodes.first.prompt = "{{bad}} {{codex_1.output}} {{codex_2.output}}";
    draft.nodes.out.template = "{{input_1.unknown}}";
    expect(buildExecutionPlan(draft)).toEqual({
      ok: false,
      failure: {
        code: "not_ready",
        issues: [
          {
            code: "invalid_reference",
            nodeId: "first",
            message: "Malformed reference: {{bad}}",
          },
          {
            code: "invalid_reference",
            nodeId: "first",
            message: "Unresolved reference: {{codex_1.output}}",
          },
          {
            code: "invalid_reference",
            nodeId: "first",
            message: "Unresolved reference: {{codex_2.output}}",
          },
          {
            code: "invalid_reference",
            nodeId: "out",
            message: "Unresolved reference: {{input_1.unknown}}",
          },
        ],
      },
    });
  });

  it("allows all ancestor references, retaining the original template", () => {
    const draft = chain([{ name: "task", description: "", required: true }]);
    draft.nodes.out.template =
      "{{input_1.task}} {{codex_1.output}} {{codex_2.output}}";
    expect(planFor(draft).nodes.at(-1)).toMatchObject({
      template: draft.nodes.out.template,
    });
  });
});

describe("execution inputs", () => {
  function variable(
    name: string,
    required = false,
    defaultValue?: string,
  ): Variable {
    return {
      name,
      description: "",
      required,
      ...(defaultValue === undefined ? {} : { defaultValue }),
    };
  }

  it("applies defaults only to omitted fields and preserves strings literally", () => {
    const plan = planFor(
      direct([
        variable("task", true, "default"),
        variable("override", false, "fallback"),
        variable("optional"),
        variable("requiredDefault", true, "  default  "),
        variable("blankDefault", false, ""),
      ]),
    );
    const result = validateExecutionInputs(plan, {
      task: "  {{literal}}  ",
      override: "",
    });
    expect(result).toEqual({
      ok: true,
      bindings: {
        "input_1.task": "  {{literal}}  ",
        "input_1.override": "",
        "input_1.optional": "",
        "input_1.requiredDefault": "  default  ",
        "input_1.blankDefault": "",
      },
    });
    if (result.ok) expect(Object.isFrozen(result.bindings)).toBe(true);
  });

  it("reports all problems in a stable order and omits partial bindings", () => {
    const plan = planFor(
      direct([
        variable("task", true),
        variable("blank", true, " "),
        variable("override", true, "fallback"),
        variable("wrong", false, "fallback"),
      ]),
    );
    const result = {
      ok: false,
      failure: {
        code: "invalid_inputs",
        issues: [
          { code: "unknown_input", variable: "Task" },
          { code: "unknown_input", variable: "extra" },
          { code: "missing_required", variable: "task" },
          { code: "blank_required", variable: "blank" },
          { code: "blank_required", variable: "override" },
          { code: "invalid_value", variable: "wrong" },
        ],
      },
    };
    expect(
      validateExecutionInputs(plan, {
        extra: "",
        Task: "wrong case",
        override: "",
        wrong: null,
      }),
    ).toEqual(result);
    expect(
      validateExecutionInputs(plan, {
        Task: "wrong case",
        wrong: undefined,
        extra: "",
        override: "\t",
      }),
    ).toEqual(result);
    expect(
      validateExecutionInputs(plan, {
        task: "ok",
        blank: "valid",
        override: "ok",
      }).ok,
    ).toBe(true);
  });

  it("recognizes prototype-sensitive names only when supplied as own properties", () => {
    const plan = planFor(
      direct([variable("__proto__", true), variable("constructor", true)]),
    );
    expect(validateExecutionInputs(plan, {})).toEqual({
      ok: false,
      failure: {
        code: "invalid_inputs",
        issues: [
          { code: "missing_required", variable: "__proto__" },
          { code: "missing_required", variable: "constructor" },
        ],
      },
    });
    expect(
      validateExecutionInputs(plan, {
        ["__proto__"]: "safe",
        constructor: "also safe",
      }),
    ).toEqual({
      ok: true,
      bindings: {
        "input_1.__proto__": "safe",
        "input_1.constructor": "also safe",
      },
    });
    expect(
      validateExecutionInputs(
        plan,
        Object.assign(Object.create(null), {
          ["__proto__"]: "safe",
          constructor: "safe",
        }),
      ).ok,
    ).toBe(true);
  });

  it.each([
    null,
    undefined,
    "",
    42,
    [],
    new Date(),
    Object.create({ task: "inherited" }),
    { [Symbol("task")]: "text" },
  ])(
    "rejects input outside the plain string-keyed object boundary (%j)",
    (input) => {
      expect(validateExecutionInputs(planFor(direct()), input)).toEqual({
        ok: false,
        failure: {
          code: "invalid_inputs",
          issues: [{ code: "invalid_input_object" }],
        },
      });
    },
  );

  it("rejects accessors without running them", () => {
    const inputs = {
      get task(): string {
        throw new Error("getter executed");
      },
    };
    expect(
      validateExecutionInputs(planFor(direct([variable("task")])), inputs),
    ).toEqual({
      ok: false,
      failure: {
        code: "invalid_inputs",
        issues: [{ code: "invalid_value", variable: "task" }],
      },
    });
  });
});

describe("execution lifecycle", () => {
  it("enforces every run and node transition, including terminal states", () => {
    const execution: Record<ExecutionStatus, ExecutionStatus[]> = {
      pending: ["running", "cancelled"],
      running: ["completed", "failed", "cancelled"],
      completed: [],
      failed: [],
      cancelled: [],
    };
    const nodes: Record<NodeExecutionStatus, NodeExecutionStatus[]> = {
      ...execution,
      pending: [...execution.pending, "skipped"],
      skipped: [],
    };
    const executionStatuses: ExecutionStatus[] = [
      "pending",
      "running",
      "completed",
      "failed",
      "cancelled",
    ];
    const nodeStatuses: NodeExecutionStatus[] = [
      ...executionStatuses,
      "skipped",
    ];
    for (const from of executionStatuses)
      for (const to of executionStatuses)
        expect(canTransitionExecution(from, to)).toBe(
          execution[from].includes(to),
        );
    for (const from of nodeStatuses)
      for (const to of nodeStatuses)
        expect(canTransitionNode(from, to)).toBe(nodes[from].includes(to));
  });

  it("keeps context per run and types executor outcomes by node kind", () => {
    const plan = planFor(direct());
    const workspace = {
      workspaceId: "workspace",
      workspaceRevision: 1,
      workingDirectory: "/workspace",
    };
    const first: ExecutionContext = {
      executionId: "first",
      workspace,
      inputs: {},
      outputs: {},
    };
    const second: ExecutionContext = {
      executionId: "second",
      workspace,
      inputs: {},
      outputs: { "codex_1.output": "value" },
    };
    expect(first.outputs["codex_1.output"]).toBeUndefined();
    expect(second.outputs["codex_1.output"]).toBe("value");
    expect(plan).not.toHaveProperty("outputs");

    type Codex = Extract<PlannedNode, { type: "Codex" }>;
    type Input = Extract<PlannedNode, { type: "Input" }>;
    expectTypeOf<NodeExecutor<Codex>>().parameters.toEqualTypeOf<
      [Codex, ExecutionContext, AbortSignal]
    >();
    expectTypeOf<NodeExecutor<Codex>>().returns.toEqualTypeOf<
      Promise<NodeExecutionResult<Codex>>
    >();
    expectTypeOf<
      Extract<NodeExecutionResult<Codex>, { status: "completed" }>
    >().toEqualTypeOf<Readonly<{ status: "completed"; output: string }>>();
    expectTypeOf<
      Extract<NodeExecutionResult<Input>, { status: "completed" }>
    >().toEqualTypeOf<Readonly<{ status: "completed" }>>();
    expectTypeOf<
      Extract<NodeExecutionResult<Codex>, { status: "failed" }>
    >().not.toHaveProperty("output");
    expectTypeOf<
      Extract<NodeExecutionResult<Codex>, { status: "cancelled" }>
    >().not.toHaveProperty("output");
  });
});
