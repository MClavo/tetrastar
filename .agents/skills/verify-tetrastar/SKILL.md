---
name: verify-tetrastar
description: Verify Tetrastar changes with repository quality gates, Vitest and Chromium. Use for runtime acceptance checks, visual inspection, failure diagnosis and evidence collection.
---

Work from the repository root with Node 24.12+ and installed lockfile dependencies.

## Choose scope

- For isolated logic or state operations, run `npm run test:unit` (`*.test.ts[x]`). For API, module or infrastructure boundaries, run `npm run test:integration` (`*.integration.test.ts[x]`). Use a fresh Fastify app, injection and teardown as in the health test.
- `npm run check` covers formatting, lint, types, architecture, both Vitest projects and the build. Use `npm run verify` for the complete gate including Chromium. Avoid repeating checks that are already included.
- For runtime changes, reproduce the affected behavior and assert the requested outcome. Static checks alone are insufficient. The startup smoke test covers only initial connectivity.

## Exercise the application

1. Install Chromium if missing with `npx playwright install --only-shell chromium` for headless runs. Use `npx playwright install chromium` for headed inspection.
2. Run `npm run test:e2e` to build and launch the isolated Fastify application at `http://127.0.0.1:5174`. Set `E2E_PORT` in the shell to change ports. Never reuse or stop a developer server. With a display, use `npm run test:e2e:ui` to inspect actions, DOM snapshots, console and network. Restart after source edits to rebuild.
3. For task-specific checks, add or adapt a Playwright spec in `e2e/`. Run `npm run test:e2e -- e2e/smoke.spec.ts --trace on` with the relevant filename. Use the fresh page fixture, register error listeners before navigation as in the smoke test, interact by role or label and await visible outcomes. Check console errors, uncaught exceptions, failed requests and HTTP error responses. Limit expected exceptions to the exact scenario.
4. For visual changes, inspect the rendered page at relevant sizes whenever possible. In headless mode capture and open a screenshot using `await page.screenshot({ path: test.info().outputPath("view.png") })`. Keep useful regression tests and remove temporary probes.

## Diagnose and report

Inspect `test-results/` and `npx playwright show-report playwright-report`. Open a trace with `npx playwright show-trace <trace.zip>`. Preserve needed evidence before rerunning. Separate missing binaries, blocked ports or sandbox failures from application errors using server logs and trace details.

Close UI and trace viewers and stop only your own commands. Playwright tears down its browser contexts and server. Report checks passed, failed, retried or skipped, observed outcomes, evidence paths and remaining limitations. Explicitly flag unavailable browser or visual inspection.
