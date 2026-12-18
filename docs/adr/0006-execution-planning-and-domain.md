# ADR 0006 — Execution planning and domain

Proposed · 2026-12-17

## Ownership

The backend execution module owns readiness, planning, runtime inputs and the sequential execution. It uses the public shared blueprint package for structural validation and template references. Keeping planning in the backend gives execution a single owner and limits the shared package to blueprint rules used across the application. The editor and persistence can continue accepting valid drafts with incomplete chains or unfinished template text. [ADR 0001](0001-feature-oriented-modular-monolith.md) and [ADR 0002](0002-blueprint-documents.md) define these boundaries.

## Planning

`buildExecutionPlan` accepts a blueprint definition and validates it with the shared parser, including the sequential graph constraints. Readiness requires exactly one Input and one Output and a path from Input to Output that visits every node. The path can include zero or more Codex nodes. The planner follows links, so node and link storage order and visual positions do not affect the resulting order.

Codex prompts and Output templates must contain nonblank text. All references must pass shared template validation against the declarations and Codex outputs of preceding nodes. Self, forward, unknown and malformed references prevent planning. The planner preserves each template verbatim for later rendering. A template with references can still render to an empty string at runtime.

The plan contains a deeply frozen, ordered copy of the IDs, stable reference keys and execution configuration. The source definition stays editable. The plan carries no positions, links, issuance counters or mutable run state. Structural failure stops readiness checks. Once topology passes, the planner reports content issues in execution order.

## Runtime inputs

`validateExecutionInputs` reads own string-valued properties of a plain object. Names are case-sensitive. Unknown keys and non-string values fail validation, including a key supplied with `undefined`. An omitted key uses its declared default if present. An omitted optional variable with no default resolves to an empty string. A required variable needs a supplied value or default containing nonblank text. Blank optional values and whitespace in accepted strings are preserved. An explicit empty string overrides the default.

Success yields frozen bindings keyed by qualified references such as `input_1.task`. Failure yields typed issues without the supplied values or partial bindings. Unknown names are reported in sorted order, followed by issues in variable declaration order.

## Lifecycle and executor contracts

A run starts pending and can transition to running or cancelled. A running run can complete, fail or be cancelled. Nodes follow the same transitions and can also move from pending to skipped. Terminal states have no outgoing transitions. The runner marks downstream pending nodes skipped after a failure or cancellation.

The runner owns execution identity, lifecycle and immutable snapshots. An executor receives its planned node, the pinned workspace, validated inputs, previously completed outputs and an abort signal. Each executor returns a completed, failed or cancelled outcome. Codex text is published under its qualified output reference after the session closes and the workspace is revalidated. The Output node supplies the execution result. Template rendering rejects missing or malformed references and substitutes values once, so inserted strings stay literal.

The app composes the runner with the workspace resolver and Codex service. The internal caller supplies a workspace ID and expected revision. The runner pins the resolved canonical directory and checks the full context before dispatch and before publishing a completed result. Codex uses a fresh session per node according to [ADR 0005](0005-codex-app-server.md). Blueprint variables carry context between sessions.

The runtime reserves one execution slot per app instance before admission and holds it through cleanup. Failure or cancellation preserves completed nodes and skips pending nodes. App shutdown stops admission, aborts execution and closes Codex clients before closing the database. Callers receive terminal snapshots through the completion promise. The runtime exposes the active snapshot and retains the most recent 20 terminal snapshots for HTTP-admitted runs. It publishes the terminal snapshot before releasing the slot. The snapshots are process-local and are cleared on restart.

## HTTP and editor

The execution routes use the local API guard and accept explicit saved blueprint and workspace revisions. The blueprint service loads the saved definition. The execution service checks readiness, runtime inputs and workspace context before admitting a run. The HTTP snapshot includes pinned identities and ordered node states. It omits runtime bindings, workspace paths, intermediate output and raw Codex errors.

The editor confirms a save for new and changed drafts. The workspace feature owns the selected workspace for the tab. The execution feature owns the current run in a separate Zustand store and polls while it is active. The run dialog can close while polling continues. Canvas status requires a clean draft matching the executed blueprint ID and revision.
