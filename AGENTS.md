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

## Execution efficiency

- Batch independent read-only operations when practical.
- Avoid frequent polling of running processes. Use the longest practical waiting interval (30–60 seconds when supported).
- Limit command output to relevant diagnostics. Do not repeatedly inspect unchanged logs or files.
- Run targeted checks during implementation and broader checks after completing the change.
- Do not repeat checks already covered by a successful aggregate command.
- Never invoke the live Codex smoke test unless explicitly requested.

## Automated verification

The Codex Stop hook automatically runs `npm run verify` when relevant files have changed.

- Complete the requested implementation before final verification.
- Do not manually run aggregate verification commands (`npm run check`, `npm run verify`).
- Run targeted tests during implementation only when necessary to validate correctness or resolve uncertainty.
- If the Stop hook reports failures, fix related issues together and let the hook verify the changes again.
- Never bypass, modify, or weaken the verification hook to make a task pass.
- Never invoke the live Codex smoke test unless explicitly requested.
- Report verification failures or incomplete verification accurately.
