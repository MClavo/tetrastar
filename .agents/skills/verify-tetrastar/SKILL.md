---
name: verify-tetrastar
description: Verify Tetrastar behavior with targeted checks, Vitest and Playwright. Use for runtime acceptance, visual inspection, failure diagnosis and regression testing.
---

Work from the repository root with Node 24.12+ and installed lockfile dependencies.

## Verification policy

The Codex Stop hook owns final aggregate verification.

- Run targeted checks during implementation only when necessary to reproduce a defect, validate behavior or resolve material uncertainty.
- Prefer individual tests, file filters and focused scenarios over entire suites.
- Delegate broader regression testing, static checks and builds to the Stop hook.
- Do not repeat checks solely for final confirmation.
- Do not manually run `npm run check` or `npm run verify` while the hook is active.
- If the hook is unavailable, perform verification appropriate to the change.
- Never weaken quality gates or invoke the live Codex smoke test unless explicitly requested.

CI runs the complete verification gate on every push and pull request.

## Verification scope

Select the smallest check that provides meaningful evidence:

- Documentation changes: targeted formatting or documentation checks.
- Domain or state changes: targeted unit tests.
- API or persistence changes: targeted integration tests.
- UI behavior changes: targeted Playwright scenarios.
- Visual changes: interactive browser inspection.

Do not run every applicable check by default.

## Static checks and Vitest

Available commands:

- `npm run format:check`
- `npm run lint`
- `npm run typecheck`
- `npm run check:deps`
- `npm run test:unit`
- `npm run test:integration`

Pass relevant file paths or test filters for targeted feedback.

Follow existing fixtures, Fastify injection and teardown patterns. Reuse existing test helpers without changing unrelated behavior.

For runtime changes, obtain direct evidence of the affected behavior through focused tests or runtime inspection. Static checks alone do not establish runtime correctness.

Some Codex integration fixtures require local subprocess execution and loopback connections. If a sandbox restriction prevents these operations, follow the applicable permission policy instead of repeatedly retrying or changing application behavior.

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
- Capture and inspect screenshots when visual validation is required.
- Inspect console messages and network requests only when relevant.
- Reuse the browser session throughout verification.
- Use `playwright-cli --help` when additional commands are needed.
- If the CLI is unavailable, fall back to existing Playwright Test infrastructure.

Never attach to or close the user's browser sessions.

## End-to-end regression tests

Use Playwright Test for reproducible behavioral assertions and regression coverage.

- Install Chromium if missing with `npx playwright install --only-shell chromium`.
- `npm run test:e2e` builds and tests the isolated production application.
- Run targeted scenarios with `npm run test:e2e -- e2e/<spec>.spec.ts`.
- Use `E2E_PORT` to avoid port conflicts.
- Follow existing fixtures, accessible selectors and error-listener patterns.
- Check visible outcomes and relevant runtime errors.
- Enable additional tracing only when needed to diagnose failures.

Keep useful regression tests and remove temporary probes.

## Development-only UI playground

Vite excludes the playground from production.

Start an isolated frontend server with `npm run dev -w frontend`. Use a free `FRONTEND_PORT` if necessary.

Open `http://127.0.0.1:5173/?ui` with Playwright CLI, substituting the actual port. Exercise affected controls and compare visual and keyboard behavior with `docs/design.md`.

## Failure diagnosis

- Inspect relevant failure output before opening reports, screenshots or traces.
- Distinguish application defects from missing dependencies, blocked ports and sandbox failures.
- If an unexpected failure appears unrelated to the requested changes, reproduce the smallest failing check against the unchanged baseline before extensive debugging.
- Report confirmed pre-existing failures without investigating or fixing them further unless they block the requested outcome or require resolution under the verification policy.
- Batch related corrections before rerunning a check.
- Avoid frequent process polling and repeated inspection of unchanged output.
- Close only browser sessions and servers started for the current task.

## Final verification and reporting

Complete a coherent implementation before triggering final verification.

If the Stop hook reports failures, fix related issues together and let the hook verify the corrected implementation.

Never bypass, modify, poll or manually invoke the hook to make a task pass.

Report checks passed, failed or skipped, relevant evidence and remaining limitations. Distinguish confirmed results from verification delegated to the hook.

Keep the report concise.
