import { it, expect } from "vitest";
import {
  parseTemplate,
  validateTemplate,
  resolveTemplate,
  variableError,
} from "../src/index.ts";

const task = {
  name: "task",
  description: "What to do",
  required: true,
  defaultValue: "",
};
it.each(["", "9x", "two words", "a.b", "task-1", "é", "a\n"])(
  "rejects the identifier %j",
  (name) => {
    expect(variableError([], name)).toBeTruthy();
  },
);
it("checks duplicates per input and permits edits to the same declaration", () => {
  expect(variableError([task], "task")).toContain("already");
  expect(variableError([task], "task", "task")).toBeNull();
  expect(variableError([task], "Task")).toBeNull();
  expect(variableError([], "_task2")).toBeNull();
});

it("parses adjacent tokens and preserves ordinary braces", () => {
  expect(parseTemplate("{a}{{input_1.task}}{{codex_1.output}}!")).toEqual([
    { kind: "text", text: "{a}" },
    { kind: "reference", text: "{{input_1.task}}", key: "input_1.task" },
    { kind: "reference", text: "{{codex_1.output}}", key: "codex_1.output" },
    { kind: "text", text: "!" },
  ]);
});
it.each([
  "{{x}}",
  "{{a.b.c}}",
  "{{ a.b }}",
  "{{a.1}}",
  "{{a.b",
  "{{",
  "{{}}",
  "{{a.b()}}",
])("keeps malformed input %j literal", (text) => {
  expect(validateTemplate(text, [])).toEqual(["Malformed reference: " + text]);
  expect(resolveTemplate(text, new Map([["a.b", "value"]]))).toBe(text);
});
it.each(["}}", '{"data":{"a":1}}', "if (x) { if (y) { run(); }}"])(
  "treats unmatched closing braces in %j as text",
  (text) => {
    expect(parseTemplate(text)).toEqual([{ kind: "text", text }]);
    expect(validateTemplate(text, [])).toEqual([]);
    expect(resolveTemplate(text, new Map())).toBe(text);
  },
);
it.each(["{{", "{{unfinished\nTask: "])(
  "recovers at the next opening delimiter after %j",
  (prefix) => {
    const text = prefix + "{{input_1.task}}{{missing.key}}}}";
    const groups = [{ id: "start", references: ["input_1.task"] }];
    expect(validateTemplate(text, groups)).toEqual([
      "Malformed reference: " + prefix,
      "Unresolved reference: {{missing.key}}",
    ]);
    expect(resolveTemplate(text, new Map([["input_1.task", "review"]]))).toBe(
      prefix + "review{{missing.key}}}}",
    );
  },
);
it("substitutes all occurrences literally, including empty strings, without rescanning values", () => {
  const values = new Map([
    ["a.b", "$&{{a.c}}"],
    ["a.c", ""],
  ]);
  expect(resolveTemplate("{{a.b}}/{{a.b}}/{{a.c}}/{{a.d}}", values)).toBe(
    "$&{{a.c}}/$&{{a.c}}//{{a.d}}",
  );
  expect(resolveTemplate("", values)).toBe("");
});
