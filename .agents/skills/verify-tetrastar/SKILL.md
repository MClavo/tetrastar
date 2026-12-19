---
name: verify-tetrastar
description: Select and run targeted verification of Tetrastar behavior, regression tests, visual inspection and failure diagnosis. Use when runtime acceptance or verification evidence is needed.
---

# Verify Tetrastar

Work from the repository root with Node 24.12+ and installed lockfile dependencies.

## Verification policy

The Codex Stop hook owns final aggregate verification.

- Run targeted checks during implementation only when necessary to reproduce a defect, validate behavior or resolve material uncertainty.
- Prefer individual tests, file filters and focused scenarios over entire suites.
- Delegate broader regression testing, static checks and builds to the Stop hook.
- Do not repeat checks solely for final confirmation or manually run `npm run check` or `npm run verify` while the hook is active.
- If the hook is unavailable, perform verification appropriate to the change.
- Never weaken quality gates or invoke the live Codex smoke test unless explicitly requested.

CI runs the complete verification gate on every push and pull request.

## Select the necessary procedure

Read only the relevant reference sections. Do not load all references by default. Group independent required reference reads and reuse previously established evidence.

| Need                                                                                      | Reference                                                   |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Documentation, static checks, domain or state tests, API or persistence integration tests | [Static checks and Vitest](references/static-and-vitest.md) |
| Exploratory UI behavior, visual acceptance or playground                                  | [Browser verification](references/browser-verification.md)  |
| Reproducible browser behavior and regression coverage                                     | [End-to-end tests](references/end-to-end.md)                |
| Unexpected failures, sandbox restrictions or Stop hook failures                           | [Failure diagnosis](references/failure-diagnosis.md)        |

For runtime changes, obtain direct evidence of the affected behavior through focused tests or runtime inspection. Static checks alone do not establish runtime correctness. Do not run every applicable check by default.

## Final verification and reporting

Complete a coherent implementation before triggering final verification. If the Stop hook reports failures, fix related issues together and let the hook verify the corrected implementation.

Never bypass, modify, poll or manually invoke the hook to make a task pass.

Report checks passed, failed or skipped, relevant evidence and remaining limitations. Distinguish confirmed results from verification delegated to the hook. Keep the report concise.
