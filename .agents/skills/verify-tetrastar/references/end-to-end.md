# End-to-end regression tests

Use Playwright Test for reproducible behavioral assertions and regression coverage.

- Install Chromium if missing with `npx playwright install --only-shell chromium`.
- `npm run test:e2e` builds and tests the isolated production application; delegate the full suite to the Stop hook while it is active.
- Run targeted scenarios with `npm run test:e2e -- e2e/<spec>.spec.ts`.
- Use `E2E_PORT` to avoid port conflicts.
- Follow existing fixtures, accessible selectors and error-listener patterns.
- Check visible outcomes and relevant runtime errors.
- Enable additional tracing only when needed to diagnose failures.

Keep useful regression tests and remove temporary probes. Do not invoke the live Codex smoke test unless explicitly requested.
