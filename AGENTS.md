# Tetrastar

Tetrastar is a local application for editing blueprints and running them with Codex.

## Ownership

- `frontend/` owns the React UI and editor interactions. For UI work, consult [the design reference](docs/design.md) and reuse [shared components](frontend/src/shared/components/ui/) and [playground examples](frontend/src/app/Playground.tsx).
- `backend/` owns the Fastify API, local resources, persistence and Codex integration.
- `packages/blueprints/` owns blueprint data, domain rules and document validation.
- `e2e/` exercises the built application. Root scripts coordinate all npm workspaces.

Read the relevant [architecture decisions](docs/adr/), starting with [ADR 0001](docs/adr/0001-feature-oriented-modular-monolith.md) for module and state ownership. Get explicit approval before changing an accepted decision.

## Making changes

Inspect the working tree first and preserve existing user changes. Keep the diff focused on the request and follow patterns in the owning workspace. Write source code and documentation in English.

Treat external input and agent output as untrusted data. Validate it at the boundary and check authorization before acting on it.

Prefer types, APIs, automated restrictions and regression tests over additional instructions. Never weaken a quality gate or existing test to make a change pass.

## Development and verification

Run commands from the repository root with Node 24.12+ and lockfile dependencies installed.

Use `verify-tetrastar` for verification procedures and runtime acceptance.

The Codex Stop hook owns final aggregate verification. Run only targeted checks necessary during implementation. Never manually duplicate the aggregate gate while the hook is active.

Never weaken quality gates or invoke the live Codex smoke test unless explicitly requested.

## Execution efficiency

- Keep investigation proportional to scope, risk and uncertainty.
- Start from the provided findings, file locations and existing evidence.
- Prefer symbol searches and focused line ranges over complete file reads.
- Batch independent read-only operations when practical.
- Avoid redundant investigation, checks and process polling.
- Limit tool output to relevant diagnostics.
- Reuse existing patterns and fixtures.
- Keep progress updates and final summaries concise.
- Stop once the requested outcome is achieved and required verification is delegated or completed.
