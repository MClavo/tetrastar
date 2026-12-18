# Tetrastar

Tetrastar is a local application for editing blueprints and running them with Codex.

## Ownership

- `frontend/` owns the React UI and editor interactions. For changes affecting appearance or interaction design, consult the relevant sections of [the design reference](docs/design.md). Reuse [shared components](frontend/src/shared/components/ui/) and [playground examples](frontend/src/app/Playground.tsx) when introducing or modifying UI controls.
- `backend/` owns the Fastify API, local resources, persistence and Codex integration.
- `packages/blueprints/` owns blueprint data, domain rules and document validation.
- `e2e/` exercises the built application. Root scripts coordinate all npm workspaces.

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

Never weaken quality gates or invoke the live Codex smoke test unless explicitly requested.

## Exploration and execution efficiency

- Treat supplied findings, file locations and implementation guidance as the starting point. Validate them locally rather than rediscovering the problem.
- Start with the affected symbols, their immediate contracts and relevant tests. Expand inspection only to resolve a concrete uncertainty or assess a material risk.
- Prefer symbol searches and focused line ranges. Read complete files only when their overall structure is relevant.
- Consult documentation and ADRs only when their decisions constrain the requested change. Read relevant sections rather than entire documents by default.
- Begin implementation once the affected behavior, constraints and regression strategy are understood. Resolve remaining local questions during implementation.
- Do not explore unrelated modules, enumerate the repository or load additional skills speculatively.
- Batch independent reads, reuse previously inspected context and limit command output to relevant evidence.
- Avoid redundant checks, repeated inspection and unnecessary process polling.
- Stop once the requested outcome is achieved and required verification is completed or delegated.
