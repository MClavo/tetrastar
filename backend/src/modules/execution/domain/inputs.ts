import type { ExecutionPlan } from "./plan.ts";

export type ReferenceValues = Readonly<Record<string, string | undefined>>;

type InputIssue =
  | { code: "invalid_input_object" }
  | {
      code:
        | "unknown_input"
        | "invalid_value"
        | "missing_required"
        | "blank_required";
      variable: string;
    };

export type InputValidationFailure = Readonly<{
  code: "invalid_inputs";
  issues: readonly Readonly<InputIssue>[];
}>;

export type InputValidationResult =
  | Readonly<{ ok: true; bindings: ReferenceValues }>
  | Readonly<{ ok: false; failure: InputValidationFailure }>;

function invalidInputs(issues: InputIssue[]): InputValidationResult {
  return { ok: false, failure: { code: "invalid_inputs", issues } };
}

function isInputObject(value: unknown): value is object {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return (
    (prototype === Object.prototype || prototype === null) &&
    Object.getOwnPropertySymbols(value).length === 0
  );
}

export function validateExecutionInputs(
  plan: ExecutionPlan,
  inputs: unknown,
): InputValidationResult {
  if (!isInputObject(inputs))
    return invalidInputs([{ code: "invalid_input_object" }]);

  const [input] = plan.nodes;
  const names = new Set(input.variables.map(({ name }) => name));
  const issues: InputIssue[] = [];
  for (const variable of Object.getOwnPropertyNames(inputs).sort()) {
    if (!names.has(variable)) issues.push({ code: "unknown_input", variable });
  }

  const bindings: Record<string, string> = {};
  for (const { name, required, defaultValue } of input.variables) {
    const property = Object.getOwnPropertyDescriptor(inputs, name);
    const value: unknown = property ? property.value : defaultValue;
    if (property && typeof value !== "string") {
      issues.push({ code: "invalid_value", variable: name });
    } else if (required && value === undefined) {
      issues.push({ code: "missing_required", variable: name });
    } else if (required && typeof value === "string" && value.trim() === "") {
      issues.push({ code: "blank_required", variable: name });
    } else {
      bindings[input.referenceKey + "." + name] =
        typeof value === "string" ? value : "";
    }
  }

  if (issues.length) return invalidInputs(issues);
  return { ok: true, bindings: Object.freeze(bindings) };
}
