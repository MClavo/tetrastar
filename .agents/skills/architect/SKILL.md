---
name: architect
description: Validate proposed designs or design non-trivial Tetrastar changes to product workflows, module boundaries state ownership, public APIs, domain models, execution semantics or infrastructure. Skip routine edits.
---

# Design the change

Scale design depth to the scope, uncertainty and risk of the change. Follow the exploration policy in `AGENTS.md`. Choose one mode; do not perform a full design investigation by default.

## Product design prerequisite

For changes that introduce or materially alter user-facing behavior, establish:

- The user goal and the problem being solved.
- The entry point, primary interaction and expected outcome.
- The relevant information, available actions and state transitions.
- Applicable loading, empty, failure and recovery states.
- Observable acceptance criteria.

Reuse an existing product specification when available.

Separate product decisions from technical decisions. Do not silently resolve material product uncertainties through implementation assumptions.

## Design validation

Use when the defect or proposed design is already well understood and the remaining task is to verify the approach. Reuse supplied evidence.

1. Validate the affected behavior, immediate contracts and relevant architectural constraints.
2. Check that the proposed change preserves ownership, invariants and important failure behavior.
3. Identify concrete problems or unresolved material risks, and the smallest correction and verification needed.

Escalate to architectural design only if a material design question remains unresolved.

## Architectural design

Use for changes with unresolved structural decisions, public contracts, cross-module invariants or material architectural risk.

1. Trace the relevant path through callers, owners and tests. Read applicable decisions in `docs/adr/` and find an existing pattern that could support the change.
2. State the required behavior, constraints, invariants and observable acceptance criteria. Separate confirmed requirements from assumptions, unresolved product decisions and decisions the ADRs leave open.
3. Compare the simplest viable design with meaningful alternatives. Explain the cost of each. Add a layer, interface or extension point only for a demonstrated need.
4. Name the modules involved, what each owns and the direction of dependencies. Sketch concrete types and public signatures. For state changes, trace who reads and writes each value and how it stays authoritative.
5. Walk through relevant failure modes and security implications, including what happens if untrusted input is invalid or an operation stops partway through.
6. Map each invariant to an API, type, static check or test where possible. Specify how to observe success and failure for guarantees that remain runtime concerns.

Finish with the recommended design, trade-offs, verification plan and unresolved decisions. Stop at the proposal unless implementation was explicitly authorized. Obtain approval before changing an accepted ADR.
