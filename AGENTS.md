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

Run commands from the root with Node 24.12+ and dependencies installed via `npm ci`.

- `npm run dev` starts both application servers. Use `npm run build` then `npm start` to serve the built application.
- Use `npm run test:unit` or `npm run test:integration` for focused feedback.
- `npm run check` runs static checks, both test suites and the build. `npm run verify` adds Chromium end-to-end tests.

Run checks appropriate to the change. Verify changed behavior directly using [verify-tetrastar](.agents/skills/verify-tetrastar/SKILL.md). Report observed results, failures and skipped checks with reasons.
