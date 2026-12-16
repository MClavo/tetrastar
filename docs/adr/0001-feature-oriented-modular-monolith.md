# ADR 0001 — Feature-oriented modular monolith

Accepted · 2026-12-16

## Decision

Keep one local application with frontend and backend workspaces and a shared [blueprint domain](0002-blueprint-documents.md). Group changes by product capability so a feature can evolve without exposing its implementation. Introduce folders only when code needs them.

| Responsibility                     | Frontend           | Backend           |
| ---------------------------------- | ------------------ | ----------------- |
| Startup and concrete wiring        | `app/`             | `app/`            |
| Product ownership                  | `features/<name>/` | `modules/<name>/` |
| Reusable, product-independent code | `shared/`          | `shared/`         |

An external consumer imports the owner's root `index.ts`, which names the public exports. Internal files import each other directly. Shared code stays independent of product code. Composition supplies concrete implementations to backend application logic. Add an interface only when a real dependency needs one.

Domain code expresses product rules. Its imports stay within domain code, subject to ownership boundaries. Third-party imports are excluded except for Zod in the blueprint package.

## State and editor

Keep component-local state in React. When a feature needs shared state, put a private Zustand Vanilla store with Immer in `state/*.store.ts`. Define named mutations in `*.actions.ts` and selector hooks in `*.hooks.ts`. Expose those functions through `state/index.ts`. Return read-only views and keep writable references private.

Keep one owner each for the blueprint definition, visual interaction state and execution state. The frontend adapts blueprint data to React Flow and translates editor changes back into named actions. Persisting a second editable copy of the definition would create conflicting sources of truth.

## Delivery and trade-offs

Components call feature API functions. The startup health check belongs to `app/api/`. Extract shared transport only when needed. The backend owns filesystem access, processes, Codex integration and persistent data. [ADR 0003](0003-local-storage.md) covers persistence. Execution design remains deferred.

Dependency Cruiser checks resolved imports and runtime cycles. ESLint checks direct state access, public export syntax and common HTTP globals. These checks rely on file placement and recognizable syntax. Review still determines whether APIs leak mutable values indirectly, selectors are narrow, logic belongs in a component, and each kind of state has a single owner.
