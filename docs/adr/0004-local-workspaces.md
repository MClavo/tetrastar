# ADR 0004 — Local workspaces

Accepted · 2026-12-17

The backend workspace module owns registration, metadata, availability and working directory resolution. A workspace UUID survives renames and explicit directory changes. Blueprints remain independent. A future caller selects a workspace at execution time. The contracts stay in the backend until another consumer needs them.

The app applies migration 1 to 2 through [shared SQLite infrastructure](0003-local-storage.md). A strict table stores metadata and enforces unique canonical paths. Updates and deletes match both ID and revision. Deletion removes only the registration.

Registration and path changes resolve absolute paths with Node's native realpath and check directory type and access. Compare canonical strings exactly to preserve case-sensitive names. This collapses symlinks but cannot identify every filesystem alias, bind mount or replacement at the same path.

Availability is observed on demand. Metadata reads and renames work offline. The internal resolver returns the ID, revision and working directory after checking the saved canonical path and revision again. A changed target fails without rewriting the record. Checks cannot prevent subsequent filesystem changes. Execution and its authorization remain separate decisions.
