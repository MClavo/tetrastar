import { z } from "zod";

export const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/;
// IDs are also keys in ordinary objects in the editor.
export const id = z
  .string()
  .min(1)
  .refine((value) => !Object.hasOwn(Object.prototype, value));
const variable = z.strictObject({
  name: z.string().regex(identifier),
  description: z.string(),
  required: z.boolean(),
  defaultValue: z.string().optional(),
});
export type Variable = Readonly<z.infer<typeof variable>>;

const base = { id, name: z.string(), referenceKey: z.string() };
const parsedNode = z.discriminatedUnion("type", [
  z.strictObject({
    ...base,
    type: z.literal("Input"),
    variables: z.array(variable.readonly()).readonly(),
  }),
  z.strictObject({ ...base, type: z.literal("Codex"), prompt: z.string() }),
  z.strictObject({ ...base, type: z.literal("Output"), template: z.string() }),
]);
type ParsedNode = z.infer<typeof parsedNode>;
type StableKey<N extends ParsedNode> = N extends ParsedNode
  ? Omit<N, "referenceKey"> & Readonly<Pick<N, "referenceKey">>
  : never;
export type BlueprintNode = StableKey<ParsedNode>;
export const node = parsedNode.transform((value): BlueprintNode => value);
export type NodeType = BlueprintNode["type"];
export const link = z.strictObject({ id, source: id, target: id });
export type Link = z.infer<typeof link>;
