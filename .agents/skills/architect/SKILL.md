---
name: architect
description: Design non-trivial Tetrastar changes to module boundaries, state ownership, public APIs, domain models, execution semantics or infrastructure before implementation. Skip routine edits.
---

# Design the change

Scale design depth to the scope, uncertainty and risk of the change. Skip steps that do not affect the decision. For an already diagnosed defect with a clear correction, validate the proposed approach instead of repeating a full architectural investigation. Keep the proposal concise and implementation-oriented.

1. Trace the relevant path through callers, owners and tests. Read applicable decisions in `docs/adr/` and find an existing pattern that could support the change.
2. State the required behavior, constraints and invariants. Separate confirmed requirements from assumptions and decisions the ADRs leave open.
3. Compare the simplest viable design with meaningful alternatives. Explain the cost of each. Add a layer, interface or extension point only for a demonstrated need.
4. Name the modules involved, what each owns and the direction of dependencies. Sketch concrete types and public signatures. For state changes, trace who reads and writes each value and how it stays authoritative.
5. Walk through failure modes and security implications, including what happens if untrusted input is invalid or an operation stops partway through.
6. Map each invariant to an API, type, static check or test where possible. Specify how to observe success and failure for guarantees that remain runtime concerns.

Finish with the recommended design, trade-offs, verification plan and unresolved decisions. Stop at the proposal unless implementation was explicitly authorized.
