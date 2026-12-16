import { z } from "zod";
import { graphError, referenceKey } from "./blueprint.ts";
import { id, node, link } from "./model.ts";

const counter = z.int().nonnegative();
const position = z.strictObject({ x: z.number(), y: z.number() });
// Zod records silently discard __proto__. Reject it before parsing either map.
const mapInput = z
  .unknown()
  .refine(
    (value) =>
      typeof value !== "object" ||
      value === null ||
      !Object.hasOwn(value, "__proto__"),
    "Invalid map key.",
  );
const definition = z
  .strictObject({
    nodes: mapInput.pipe(z.record(id, node)),
    links: z.array(link),
    positions: mapInput.pipe(z.record(id, position)),
    issued: z.strictObject({ Input: counter, Codex: counter, Output: counter }),
  })
  .superRefine((value, ctx) => {
    const { nodes, positions, issued } = value;
    const keys = new Set<string>();
    for (const [key, item] of Object.entries(nodes)) {
      const path = ["nodes", key];
      if (item.id !== key)
        ctx.addIssue({
          code: "custom",
          path,
          message: "Node ID must match its map key.",
        });
      if (!Object.hasOwn(positions, key))
        ctx.addIssue({
          code: "custom",
          path,
          message: "Missing node position.",
        });
      const ordinal = Number(item.referenceKey.split("_")[1]);
      if (
        !Number.isSafeInteger(ordinal) ||
        ordinal < 1 ||
        ordinal > issued[item.type] ||
        item.referenceKey !== referenceKey(item.type, ordinal)
      )
        ctx.addIssue({
          code: "custom",
          path: [...path, "referenceKey"],
          message: "Invalid or unissued reference key.",
        });
      if (keys.has(item.referenceKey))
        ctx.addIssue({
          code: "custom",
          path,
          message: "Duplicate reference key.",
        });
      keys.add(item.referenceKey);
      if (item.type === "Input") {
        const names = new Set<string>();
        for (const { name } of item.variables) {
          if (names.has(name))
            ctx.addIssue({
              code: "custom",
              path: [...path, "variables"],
              message: "Duplicate variable name.",
            });
          names.add(name);
        }
      }
    }
    for (const key of Object.keys(positions)) {
      if (!Object.hasOwn(nodes, key))
        ctx.addIssue({
          code: "custom",
          path: ["positions", key],
          message: "Unknown node position.",
        });
    }
    const error = graphError(value);
    if (error)
      ctx.addIssue({ code: "custom", path: ["links"], message: error });
  });

export type BlueprintDefinition = z.infer<typeof definition>;
export const schemaVersion = 1;
const document = z.strictObject({
  schemaVersion: z.literal(schemaVersion, {
    error: "Unsupported blueprint schema version.",
  }),
  id,
  name: z.string(),
  revision: z.int().nonnegative(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  definition,
});
export type BlueprintDocument = z.infer<typeof document>;

export function parseDefinition(value: unknown): BlueprintDefinition {
  return definition.parse(value);
}
export function parseDocument(value: unknown): BlueprintDocument {
  return document.parse(value);
}
export function serializeDocument(value: BlueprintDocument): string {
  return JSON.stringify(parseDocument(value));
}
