# Tetrastar

Tetrastar is a local application for designing, running and monitoring agent workflows within development workspaces.
Codex is the initial execution provider.

## Ownership

- `frontend/` owns the React UI, user interactions and presentation state. For changes affecting appearance or interaction design, consult the relevant sections of [the design reference](docs/design.md). Reuse [shared components](frontend/src/shared/components/ui/) and [playground examples](frontend/src/app/Playground.tsx).
- `backend/` owns the Fastify API, local resources, persistence, process execution and external agent integration.
- `e2e/` exercises the built application.
- Root scripts coordinate all npm workspaces.

Consult applicable [architecture decisions](docs/adr/) when a change affects their constraints. Use [ADR 0001](docs/adr/0001-feature-oriented-modular-monolith.md) for module boundaries, public APIs and state ownership. Do not reread decisions unrelated to the change.

Get explicit approval before changing an accepted decision.

## Making changes

Inspect the working tree first and preserve existing user changes. Keep the diff focused on the request and follow patterns in the owning workspace. Write source code and documentation in English.

Treat external input and agent output as untrusted data. Validate it at the boundary and check authorization before acting on it.

Prefer types, APIs, automated restrictions and regression tests over additional instructions. Never weaken a quality gate or existing test to make a change pass.

## Development and verification

Run commands from the repository root with Node 24.12+ and lockfile dependencies installed.

Use `verify-tetrastar` for verification procedures and runtime acceptance.

The Codex Stop hook owns final aggregate verification. Run only targeted checks necessary during implementation. Never manually duplicate the aggregate gate while the hook is active.

Never weaken quality gates or existing tests to make a task pass. Do not invoke live external agent executions during automated verification unless explicitly requested.

## Exploration and execution efficiency

### Incremental exploration

Treat supplied findings, file locations, constraints and implementation guidance as the starting point. Validate them locally rather than rediscovering the problem.

Choose the initial exploration depth according to scope, uncertainty and risk:

- **Level 0 — Local:** Inspect affected symbols, their implementation, immediate contracts and relevant tests. Use for localized defects and routine changes.
- **Level 1 — Flow:** Trace relevant callers, dependencies, state ownership, side effects and failure paths. Use for changes spanning multiple components.
- **Level 2 — Architectural:** Inspect affected module boundaries, public contracts, applicable ADRs, invariants and meaningful design alternatives. Use for structural changes or material architectural uncertainty.

Expand exploration only to resolve a specific unanswered question or material risk. Do not advance through every level by default.

Begin implementation once the affected behavior, relevant constraints and regression strategy are understood. Resolve remaining local questions during implementation.

### Read and tool efficiency

- Identify the evidence needed for the current decision before reading files.
- Group independent searches, file reads and inspections into the same tool-call round whenever their inputs are already known.
- Do not serialize independent reads across separate reasoning turns.
- Use sequential reads only when a previous result determines what must be inspected next.
- Prefer symbol searches and focused line ranges. Read complete files only when their overall structure is relevant.
- Limit command output to evidence relevant to the current decision.
- Consult only documentation sections and ADRs that constrain the change.
- Do not enumerate unrelated modules or load additional skills speculatively.

### Evidence reuse

- Reuse previously inspected files, located symbols, confirmed findings, architectural decisions and verification results throughout the task.
- Do not repeat searches or reread unchanged content solely to reconstruct evidence already established.
- Treat findings supplied by the user or another agent as investigation inputs. Validate their critical claims locally without repeating the full investigation.
- After modifying files, reassess only evidence affected by those changes.
- Reinspect established evidence only when it is incomplete, contradictory, outdated or necessary to resolve a new material uncertainty.
- Preserve confirmed findings, relevant file locations, constraints, decisions, verification results and pending questions during context compaction.

### Execution and stopping criteria

- Batch related corrections before repeating a relevant check.
- Avoid redundant verification, unchanged output inspection and unnecessary process polling.
- Do not impose arbitrary limits on files, tool calls or investigation depth when additional evidence is necessary for correctness.
- Stop once the requested outcome is achieved and required verification is completed or delegated.
