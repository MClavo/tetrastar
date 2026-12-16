---
name: verify-tetrastar
description: Verify Tetrastar changes with repository quality gates, Vitest and Chromium. Use for runtime acceptance checks, visual inspection, failure diagnosis and evidence collection.
---

Work from the repository root with Node 24.12+ and installed lockfile dependencies.

## Static checks and Vitest

- Run `npm run format:check`, `npm run lint`, `npm run typecheck` or `npm run check:deps` for individual static checks.
- For isolated logic or state operations, run `npm run test:unit` (`*.test.ts[x]`). Integration files are excluded.
- For API, module or infrastructure boundaries, run `npm run test:integration` (`*.integration.test.ts[x]`). For Fastify routes, use a fresh app, injection and teardown as in `backend/test/health.integration.test.ts`.
- `npm run check` covers formatting, lint, types, architecture, both Vitest projects and the build. Use `npm run verify` for the complete gate including Chromium. Avoid repeating checks that are already included.
- For runtime changes, reproduce the affected behavior and assert the requested outcome. Static checks alone are insufficient. The startup smoke test covers only initial connectivity.

## End-to-end tests against the production build

1. Install Chromium if missing with `npx playwright install --only-shell chromium` for headless runs. Use `npx playwright install chromium` for headed inspection.
2. Run `npm run test:e2e` to build and launch the isolated Fastify application at `http://127.0.0.1:5174`. Set `E2E_PORT` in the shell to change ports. Never reuse or stop a developer server. With a display, use `npm run test:e2e:ui` to inspect actions, DOM snapshots, console and network. Restart after source edits to rebuild.
3. For task-specific checks, add or adapt a Playwright spec in `e2e/`. Run `npm run test:e2e -- e2e/smoke.spec.ts --trace on` with the relevant filename. Use the fresh page fixture, register error listeners before navigation as in the smoke test, interact by role or label and await visible outcomes. Check console errors, uncaught exceptions, failed requests and HTTP error responses. Limit expected exceptions to the exact scenario.
4. For visual changes, inspect the rendered page at relevant sizes whenever possible. In headless mode capture and open a screenshot using `await page.screenshot({ path: test.info().outputPath("view.png") })`. Keep useful regression tests and remove temporary probes.

## Development-only UI playground

Vite excludes the playground from production. Playwright UI mode still tests the build. For shared components, open `http://127.0.0.1:5173/?ui` on your own Vite server, substituting the actual `FRONTEND_PORT`. Reuse a server you started for this task. Otherwise run `npm run dev -w frontend` alone. If the port is occupied, choose a free one, for example `FRONTEND_PORT=5183 npm run dev -w frontend`. Leave developer sessions untouched.

Confirm the “UI playground” heading, exercise the affected controls and compare their appearance and keyboard behavior with `docs/design.md`. Stop any server you started when finished.

## Diagnose and report

Inspect `test-results/` and `npx playwright show-report playwright-report`. Open a trace with `npx playwright show-trace <trace.zip>`. Preserve needed evidence before rerunning. Separate missing binaries, blocked ports or sandbox failures from application errors using server logs and trace details.

Close UI and trace viewers and stop only your own commands. Playwright tears down its browser contexts and server. Report checks passed, failed, retried or skipped, observed outcomes, evidence paths and remaining limitations. Explicitly flag unavailable browser or visual inspection.
