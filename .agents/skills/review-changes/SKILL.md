---
name: review-changes
description: Review a Tetrastar implementation diff for actionable defects, regressions, architectural drift and missing behavioral coverage. Use when asked to assess changes.
---

# Review the diff

Keep the review proportional to risk and scope. Leave files unchanged unless edits are explicitly requested. Follow the incremental exploration, grouped reads and evidence reuse policy in `AGENTS.md`.

## Investigation strategy

- Start from the requested diff, not from a repository-wide inspection.
- For localized changes, examine changed symbols, immediate contracts, relevant tests and plausible regressions.
- For cross-component changes, trace affected callers, state ownership, side effects and failure paths.
- For changes to public contracts, architectural boundaries, concurrency, security or execution semantics, inspect the applicable ADRs and relevant invariants.
- Expand the review only to validate a finding or resolve a material risk. Do not skip necessary checks because a diff is small.
- Prefer static evidence. Run targeted tests only when they materially increase confidence in a suspected defect.
- Do not revalidate unrelated behavior or run broad verification suites manually.

## Review procedure

1. Establish the requested baseline and inspect the relevant diff. For working tree reviews, include staged, unstaged and relevant untracked files.
2. Trace changed behavior through normal and failure paths according to the risks identified above.
3. Look for regressions, security issues and architectural violations. Where relevant, check input validation, public API compatibility, competing state owners and indirect leaks of mutable data.
4. Check for unrelated changes, duplication, dead code, speculative functionality and unnecessary abstractions. Flag concrete costs or risks. Leave out personal style preferences.
5. Assess whether tests cover important behavior and failure paths. For changes affecting appearance or interaction design, compare the relevant sections of `docs/design.md`; check accessible names, keyboard interaction and focus where affected. Use `verify-tetrastar` for targeted runtime evidence when needed.
6. Validate suspected defects against concrete scenarios. Distinguish unresolved questions from supported findings.

## Report

Lead with findings ordered by severity. Give each a file and line, trigger, issue, impact and suggested correction.

If no findings are substantiated, say so. Report only checks actually run and identify remaining coverage gaps.
