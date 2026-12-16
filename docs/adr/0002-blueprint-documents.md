# ADR 0002 — Shared blueprint domain and documents

Accepted · 2026-12-16

## Ownership

The frontend and backend consume [`@tetrastar/blueprints`](../../packages/blueprints/src/index.ts) through its root exports. The package owns node creation, sequential graph rules, variables, template operations and document validation. Zod schemas define the data types and validate external values. This adds a runtime dependency while keeping the browser and server on the same model. The package cannot import either application, UI frameworks or storage.

Development and tests use the TypeScript source. The root build compiles the package before the applications consume its JavaScript.

## Document version 1

A document has an `id`, editable `name`, `schemaVersion: 1`, nonnegative integer `revision`, UTC ISO timestamps `createdAt` and `updatedAt`, and a `definition`. The schema version identifies the JSON format. A revision identifies a change to one document for optimistic concurrency checks. Database migrations have a separate lifecycle.

- `nodes` maps stable IDs to nodes with the same ID, name, type and immutable reference key. Input stores string variable declarations with optional defaults, Codex stores a prompt and Output stores a template.
- `links` contains IDs and source and target node IDs. Element IDs are unique across nodes and links because editor selection uses a single ID. Chains may be disconnected but cannot branch, merge or cycle.
- `positions` maps each node ID to one finite `{ x, y }` pair.
- `issued` records the highest ordinal ever issued per node type, starting at zero. Deletion leaves it unchanged. Each key uses its lowercase type and a positive ordinal, such as `codex_3`.

`parseDocument` validates decoded JSON and rejects unknown versions. `serializeDocument` validates before encoding. Neither checks execution readiness. Empty prompts, malformed references and unresolved references retain their original text.

## Editor boundary

The feature store remains the sole editable draft. `extractDraft` returns a detached name and definition, projecting positions from layout. `restoreDocument` validates before replacing the draft and clearing selection, measurements, drag state and connection errors. Viewport and component state stay outside the format. Document identity, revision and timestamps belong to the [backend blueprint module](0003-local-storage.md).
