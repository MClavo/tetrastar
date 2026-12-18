---
name: verify-tetrastar
description: Verify Tetrastar changes with repository quality gates, Vitest and Playwright. Use for runtime acceptance, visual inspection, failure diagnosis and regression testing.
---

Work from the repository root with Node 24.12+ and installed lockfile dependencies.

## Verification scope

Select verification according to the affected behavior:

- Documentation-only changes: formatting and relevant documentation checks.
- Isolated domain or state changes: targeted unit tests.
- API or persistence changes: targeted integration tests.
- UI behavior changes: targeted Playwright scenarios.
- Visual changes: interactive inspection with Playwright CLI.
- Cross-cutting changes: delegate the complete verification gate to the Stop hook.

CI runs the complete verification gate on every push and pull request. Never weaken or remove existing quality gates.

## Execution efficiency

- Run targeted checks during implementation and broader checks after completing the change.
- Avoid repeating checks already covered by successful commands.
- Batch independent operations when practical.
- Avoid frequent process polling. Use longer waiting intervals (30–60 seconds when supported).
- Keep command output focused on relevant diagnostics.
- Inspect screenshots, traces and large logs only when necessary.
- Never run the live Codex smoke test unless explicitly requested.

## Static checks and Vitest

- Use `npm run format:check`, `npm run lint`, `npm run typecheck` or `npm run check:deps` for individual static checks.
- Use `npm run test:unit` for isolated logic and state operations.
- Use `npm run test:integration` for API, persistence and infrastructure boundaries. Follow the existing Fastify injection and teardown patterns.
- Pass relevant file paths or test filters for targeted feedback.
- `npm run check` covers static checks, Vitest and the build. `npm run verify` adds Chromium end-to-end tests. Both aggregate commands are covered by the Stop hook and should not be run manually when the hook is active.

For runtime changes, reproduce the affected behavior and assert the requested outcome. Static checks alone are insufficient.

## Interactive browser verification

Prefer `playwright-cli` over browser MCP tools or temporary scripts for exploratory testing and visual inspection.

Use an isolated application server and a unique named browser session:

```sh
playwright-cli -s=tetrastar-verify open http://127.0.0.1:5174
playwright-cli -s=tetrastar-verify snapshot
playwright-cli -s=tetrastar-verify screenshot
playwright-cli -s=tetrastar-verify close
```

- Use snapshot references to interact with controls.
- Prefer accessibility snapshots for structural and behavioral checks.
- Capture and open screenshots with the agent's image viewer when visual validation is required.
- Inspect console messages and network requests only when relevant.
- Reuse the browser session throughout the verification.
- Use `playwright-cli --help` for additional commands.
- If the CLI is unavailable, fall back to the existing Playwright Test infrastructure.

Never attach to or close the user's browser sessions.

## End-to-end regression tests

Use Playwright Test for reproducible behavioral assertions and regression coverage.

- Install Chromium if missing with `npx playwright install --only-shell chromium`.
- `npm run test:e2e` builds and tests the isolated production application.
- Run targeted scenarios with `npm run test:e2e -- e2e/<spec>.spec.ts`.
- Use `E2E_PORT` to avoid port conflicts.
- Follow existing fixtures, accessible selectors and error-listener patterns.
- Check visible outcomes, uncaught exceptions, failed requests and unexpected HTTP errors.
- Enable additional tracing only when needed to diagnose failures.

Keep useful regression tests and remove temporary probes.

## Development-only UI playground

Vite excludes the playground from production.

Start an isolated frontend server with `npm run dev -w frontend`. Use a free `FRONTEND_PORT` if necessary.

Open `http://127.0.0.1:5173/?ui` with Playwright CLI, substituting the actual port. Confirm the playground heading, exercise affected controls and compare visual and keyboard behavior with `docs/design.md`.

## Diagnose and report

Inspect relevant failure output before opening reports, screenshots or traces. Preserve useful evidence before rerunning.

Distinguish application defects from missing dependencies, blocked ports and sandbox failures.

Close only browser sessions and servers started for the current task.

Report checks passed, failed or skipped, observed outcomes, relevant evidence paths and remaining limitations. Explicitly flag unavailable browser or visual inspection.

## Automated final verification

The Codex Stop hook owns final verification and runs `npm run verify` without model intervention.

- Complete a coherent implementation before triggering verification.
- Run targeted tests during implementation only when necessary to resolve uncertainty.
- Do not manually run aggregate verification commands while the hook is active.
- If the hook reports failures, fix related issues together and allow the hook to verify the changes again.
- Do not poll, duplicate or manually invoke the hook.
- Never bypass, modify or weaken the hook or quality gates to make a task pass.
- If the hook is unavailable, perform the appropriate verification manually.
- Do not claim verification succeeded unless confirmed by actual results.
