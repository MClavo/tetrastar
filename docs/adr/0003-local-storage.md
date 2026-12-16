# ADR 0003 — Local blueprint storage

Accepted · 2026-12-16

## Ownership

The backend app opens one `node:sqlite` connection, injects the repository into the blueprint service and closes the database on Fastify shutdown. The module's routes validate the [HTTP contract](../../README.md#local-blueprint-api) and translate failures. The service owns document identity, timestamps and revision policy. Shared schemas validate incoming definitions and reconstructed documents. Listing reads and validates only metadata.

## Storage and concurrency

A strict `blueprints` table holds one row per document. The primary key is `id`. Columns hold `name`, `createdAt`, `updatedAt`, `schemaVersion`, `revision` and the JSON object `definition`. Startup reads SQLite's `user_version` under `BEGIN IMMEDIATE`. Migration 0 to 1 creates the table and advances the database version in the same transaction. Unknown database versions fail startup. Document versions evolve separately.

Updates validate against the saved revision. Existing node keys stay fixed, new keys must exceed their type's previous high-water mark and counters cannot decrease. Prepared UPDATE and DELETE statements match both ID and revision, so a concurrent write after validation cannot be lost. UPDATE increments the revision atomically and preserves creation time. No merge or overwrite bypass is available.

Synchronous access keeps local writes simple but blocks the server during database work. The server binds to loopback, restricts blueprint hosts and browser origins, and requires JSON mutations. Other local processes can access the API. Test servers use memory and restart tests use isolated files.
