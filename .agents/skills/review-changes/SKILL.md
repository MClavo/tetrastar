---
name: review-changes
description: Review a Tetrastar implementation diff for actionable defects, regressions, architectural drift and missing behavioral coverage. Use when asked to assess changes.
---

# Review the diff

Keep the review proportional to risk and scope. Leave files unchanged unless edits are explicitly requested.

1. Establish the requested baseline and inspect the relevant diff. For working tree reviews, include staged, unstaged and relevant untracked files. Read surrounding code, callers, tests and applicable decisions in `docs/adr/`.
2. Trace changed behavior through normal and failure paths. Look for regressions, security issues and architectural violations. Where relevant, check input validation, public API compatibility, competing state owners and indirect leaks of mutable data.
3. Check for unrelated changes, duplication, dead code, speculative functionality and unnecessary abstractions. Flag concrete costs or risks. Leave out personal style preferences.
4. Ask whether tests would catch the regression and cover important failures. For UI changes, compare with `docs/design.md` and check accessible names, keyboard interaction and focus. Use `verify-tetrastar` for targeted runtime evidence when needed.
5. Validate suspected defects against a concrete scenario. Distinguish unresolved questions from supported findings.
6. Inspect the implementation diff before reading complete files.
7. Prefer focused line ranges and symbol searches over large file dumps.
8. Preserve confirmed findings during context compaction to avoid rediscovering them.

Lead with findings ordered by severity. Give each a file and line, trigger, issue, impact and suggested correction. If none are substantiated, say so. Report only checks actually run and identify remaining coverage gaps.
