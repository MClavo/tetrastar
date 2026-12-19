---
name: correct
description: Prevent recurring Tetrastar agent mistakes through narrow engineering constraints. Use only when the user explicitly requests recurrence prevention. Do not use for fixing bugs, implementing review findings or adding ordinary regression tests.
---

# Prevent recurrence

Follow the incremental exploration and evidence reuse policy in `AGENTS.md`. Start from supplied evidence and do not reconstruct an already established diagnosis unless its critical claims need validation.

1. Reconstruct the mistake and its impact from the code, tests, local repository history and supplied evidence. Identify the root cause. Use external agent session histories only when explicitly provided or authorized.
2. Look for independent examples of the same cause. If the evidence shows only an unusual isolated case, report that limit and avoid general restrictions.
3. Reproduce the invalid case and determine why existing gates missed it. Distinguish a missing check from a check that was skipped. If enforcement already exists, address the gap in its use without adding redundant prose.
4. Choose the narrowest effective remedy within scope. Consider architecture and API design first, then types, static analysis or linting, runtime validation and regression tests, and finally written guidance. Explain why stronger options are impractical.
5. Check legitimate uses and likely false positives. Seek approval before expanding scope, changing accepted decisions, introducing broad restrictions or materially increasing tooling complexity.
6. For an authorized change, confirm representative invalid cases fail for the intended reason and valid cases still pass. If only guidance is feasible, walk through both cases and identify what still depends on judgment.

Report the evidence of recurrence, resulting constraint, enforcement point, verification results and remaining limitations. Clearly identify any proposal awaiting approval.
