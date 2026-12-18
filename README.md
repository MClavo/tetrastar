# Tetrastar

A local-first visual development environment for reusable AI workflows.

[![Quality](https://github.com/MClavo/tetrastar/actions/workflows/quality.yml/badge.svg?branch=main)](https://github.com/MClavo/tetrastar/actions/workflows/quality.yml)
![Status](https://img.shields.io/badge/status-early_development-9a6700?style=flat)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?style=flat&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-20232a?style=flat&logo=react)
![Fastify](https://img.shields.io/badge/Fastify-24292f?style=flat&logo=fastify)

## Contents

- [Overview](#overview)
- [Development status](#development-status)
- [Getting started](#getting-started)
- [Local blueprint API](#local-blueprint-api)
- [Local workspace API](#local-workspace-api)
- [Codex smoke test](#codex-smoke-test)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Development and verification](#development-and-verification)
- [Engineering practices](#engineering-practices)
- [Repository-local agent skills](#repository-local-agent-skills)
- [Acknowledgements](#acknowledgements)
- [License](#license)

## Overview

Repeating an AI-assisted development task often means reconstructing the steps and instructions from a previous conversation. Tetrastar aims to make that process explicit in a **blueprint**, a reusable workflow that developers can inspect, revise and run from a local workspace.

Design, manage and run local blueprints with Codex.

## Development status

**Early development.** Edit one blueprint at a time and save it locally. Click a palette item or drag it onto the canvas, then connect an outgoing port to an incoming port. Select a node to edit its name and configuration. You can move nodes, pan, zoom, fit the graph and delete nodes or connections.

Edit the name in the header and choose **Save** (Ctrl+S or ⌘S). **Blueprints** lists local documents by last update. Open a row to restore its graph or use its trash button to delete it after confirmation. **New blueprint** starts a blank draft. When switching with unsaved edits, choose **Save**, **Discard** or **Cancel**. Reload starts a blank editor. Reopen saved work from **Blueprints**.

Saving is explicit. There is no autosave or draft recovery. Commit variable forms with **Save variable** before saving the blueprint. If another window saves first, your changes stay in the editor. Copy any edits you need before reopening the latest version and discarding local changes. There is no automatic merge or forced overwrite. If the connection drops during the first save, check the library before retrying because the server may already have created the document.

Disconnected nodes are allowed, and connections must form sequential chains without cycles. Drafts can be saved while incomplete. Run requires a complete Input-to-Output chain and a selected workspace. Editing requires no Codex setup.

### Register a local project

Open **No workspace** in the editor header (the folder with a chevron on narrow screens). Choose **Register workspace**, enter a display name and click **Choose folder…**. Select the project folder in the device's system dialog, check the displayed path and choose **Register**. Select the available row to use it for this tab.

Tetrastar opens the dialog on the desktop where its backend runs. Linux requires a graphical session with `kdialog` or `zenity` installed.

Open the selector again to switch projects, **Clear selection**, or **Refresh** directory availability. Use the pencil to rename or change a directory, including when a project has moved. The trash button asks for confirmation and removes only the registration. Project files stay on disk.

Registrations survive reloads. Selection resets on reload and stays independent of the blueprint when you save, open or start a document. You can edit and save without a workspace. Selecting a project does not run anything.

### Variables and references

Select an Input and choose **Add variable** to declare a string with a description, required flag and optional default. Choose **Save variable** to commit it. An enabled blank default means the empty string. Names are case-sensitive, unique per Input and must match `[A-Za-z_][A-Za-z0-9_]*`.

In a Codex prompt or Output template, **Insert reference** lists variables and future Codex results from all earlier nodes in the connected chain. Insert at the caret or replace selected text. You can also type `{{input_1.task}}` or `{{codex_1.output}}` directly. Each node’s key appears below its type in the inspector. It survives display name changes and is never reassigned even after deletion and reopening.

Double braces delimit exactly two identifiers separated by a period, without spaces. The inspector flags malformed or unavailable references and preserves the text through edits and disconnections. You can keep editing while warnings are present. The domain resolver substitutes each occurrence once, treats supplied strings literally (including empty strings) and leaves malformed or missing tokens intact. The editor does not collect values or run templates.

## Getting started

Install Git, Node.js **24.12.0 or later** and npm. Run the following commands to start both application servers.

```sh
git clone https://github.com/MClavo/tetrastar.git
cd tetrastar
npm ci
npm run dev
```

Open [Tetrastar](http://127.0.0.1:5173/) and look for **Backend connected**. Vite forwards requests under `/api` to Fastify. You can also open the [health endpoint](http://127.0.0.1:3000/api/health) directly or explore the [UI playground](http://127.0.0.1:5173/?ui).

To change the default ports, copy [.env.example](.env.example) to `.env` in the repository root and adjust `FRONTEND_PORT` (Vite) or `PORT` (Fastify).

### Run the built application

Stop the development servers first to free the API port. From the repository root, run

```sh
npm run build
npm start
```

Fastify serves both the built frontend and API at [http://127.0.0.1:3000](http://127.0.0.1:3000/) by default. The build excludes the playground.

## Local blueprint API

Development and production store data in `~/.tetrastar/blueprints.sqlite`. Set `TETRASTAR_DATA_DIR` in the environment or root `.env` to choose another directory. Relative paths resolve from the repository root. The server creates missing directories and fails startup on database errors. There is no automatic recovery or backup.

Use `application/json` for writes. A draft contains exactly `schemaVersion` (1), `name` (text without NUL) and a [definition](docs/adr/0002-blueprint-documents.md). An empty draft is valid.

```sh
curl -H 'Content-Type: application/json' http://127.0.0.1:3000/api/blueprints \
  -d '{"schemaVersion":1,"name":"New draft","definition":{"nodes":{},"links":[],"positions":{},"issued":{"Input":0,"Codex":0,"Output":0}}}'
```

| Method and path            | Request body                                        | Success                                                     |
| -------------------------- | --------------------------------------------------- | ----------------------------------------------------------- |
| GET /api/blueprints        | None                                                | 200 metadata array, newest update first                     |
| POST /api/blueprints       | Draft                                               | 201 document with a new UUID, UTC timestamps and revision 1 |
| GET /api/blueprints/:id    | None                                                | 200 complete document                                       |
| PUT /api/blueprints/:id    | Draft plus `expectedRevision`                       | 200 replacement document with revision incremented          |
| DELETE /api/blueprints/:id | `{"expectedRevision":1}` using the current revision | 204 empty response                                          |

Metadata contains all document fields except `definition`. Supply the last read revision on each change. A 409 means reload and reconcile before retrying. Other errors include 400 for invalid drafts, 403 for foreign origins, 404 for missing documents, 413 for bodies over Fastify's default 1 MiB, 415 for non-JSON writes, 422 for unsupported document versions and 500 for storage failures. Errors include `statusCode`, `error` and `message`. The API is local and unauthenticated.

The list skips rows with invalid or unsupported metadata. When any rows are skipped, the `Tetrastar-Unavailable-Blueprints` response header gives their count. The library warns about skipped entries and keeps supported documents available.

## Local workspace API

[Workspaces](docs/adr/0004-local-workspaces.md) share the application database. Each record contains a server-generated UUID `id`, nonblank `name`, canonical absolute `rootPath`, integer `revision` starting at 1 and UTC ISO timestamps `createdAt` and `updatedAt`. Send only the listed fields as JSON.

| Method and path                | Request body                                    | Success                                                                                                            |
| ------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| GET /api/workspaces            | None                                            | 200 metadata array, newest update first                                                                            |
| POST /api/workspaces           | `name`, `rootPath`                              | 201 metadata and Location header                                                                                   |
| GET /api/workspaces/:id        | None                                            | 200 metadata                                                                                                       |
| PUT /api/workspaces/:id        | `name`, `expectedRevision`, optional `rootPath` | 200 metadata with incremented revision                                                                             |
| DELETE /api/workspaces/:id     | `expectedRevision`                              | 204 registration removed, files untouched                                                                          |
| GET /api/workspaces/:id/status | None                                            | 200 `{"available":true}` or `{"available":false,"code":"missing_directory","message":"Directory does not exist."}` |

Supply an absolute path on the server's OS. Registration and replacement follow symlinks and check read and traversal access. Paths are literal, without shell expansion. Omit the path or send its unchanged value to rename an unavailable workspace. Status checks never change metadata.

`POST /api/workspaces/choose-directory` accepts an empty JSON object and opens the system folder chooser. It returns 200 with a canonical `rootPath`, or `{ "rootPath": null }` on cancellation. It returns 409 if the chooser is already open and 503 if the system chooser cannot run. Choosing a folder leaves registrations and files untouched.

Errors follow the blueprint response format. Invalid input returns 400, an unknown ID 404, a stale revision or duplicate directory 409, and unexpected failures 500. Directory errors include a `code`. Status uses the same codes for unavailable directories, including `invalid_path`, `missing_directory`, `not_directory`, `permission_denied`, `target_changed` and `filesystem_error`.

Use the revision from the record you edited or confirmed for deletion as `expectedRevision`. A 409 with `Directory already registered.` means the canonical path is taken. For a revision conflict, keep a copy of your edits, refresh the list and review the current record before retrying. The editor keeps failed forms open. It checks each directory via `/status` when you open or refresh the list and after successful changes. A previously selected project can become unavailable and remains identified until cleared, replaced or removed.

Both APIs restrict Host to localhost or 127.0.0.1, check browser Origin when present, reject cross-site requests and require JSON writes. These checks do not authenticate callers or authorize filesystem access. Local processes can open the system folder chooser, read paths, probe directory availability and change registrations with the server's privileges. Keep the service on loopback in a trusted environment. Access checks depend on OS semantics and may become stale. Registration grants no execution capability.

## Running a blueprint

Select an available workspace in the editor header, then choose **Run**. For a new or edited blueprint, choose **Save and continue** to save the revision before entering inputs. Input fields follow the saved declarations and include any defaults. The backend checks readiness and inputs before admitting the run.

The execution dialog shows ordered node progress and the final output or failure. Close it to keep editing and use **View run** to reopen it. Canvas badges apply while the editor matches the executed revision. The dialog polls once per second while a run is active. If reading status fails, use **Retry status**.

### Local execution API

`POST /api/executions` takes `{ blueprintId, blueprintRevision, workspaceId, workspaceRevision, inputs }`. Both IDs are UUIDs and revisions are positive safe integers. `inputs` is an object of string values keyed by variable name. Use `{}` when supplying no overrides. Omission uses a declared default or an empty optional value. An explicit empty string overrides a default. Required values must contain nonblank text.

Admission returns `202` with `{ id }` and a `Location` header. The API reads the current saved revision and rejects a revision mismatch. `GET /api/executions/:id` returns the pinned blueprint and workspace identities, execution status and timestamps, ordered node states, and final output or sanitized failure when available. Run and node statuses are `pending`, `running`, `completed`, `failed` and `cancelled`. Nodes can also be `skipped`. Polling responses exclude workspace paths, runtime inputs and intermediate output.

Request errors include `statusCode`, `error`, `code` and `message`. Readiness and input errors include an `issues` array. Invalid requests return `400`, missing resources `404`, revision conflicts or an occupied execution slot `409`, and readiness, input or directory errors `422`. The API applies the local host, origin and JSON protections used by the document and workspace APIs.

The server allows one active run and retains the 20 most recent terminal runs in memory. An execution ID returns `404` after eviction or restart. The editor keeps its current execution ID in tab memory. Starting a run authorizes the application to use Codex within the selected directory under the configured Codex sandbox. Keep the loopback API in a trusted local environment.

Run `npm run test:integration -- backend/test/executions.integration.test.ts` for direct API checks and `npm run test:e2e -- e2e/execution.spec.ts` for the editor workflow. The isolated production-build test launcher uses the simulated Codex App Server. No credentials or model calls are needed.

## Codex smoke test

The [backend Codex integration](docs/adr/0005-codex-app-server.md) is available programmatically. The editor cannot run workflows yet.

**Opt in only if you want to spend Codex quota.** Install Codex on PATH and sign in through the CLI, including with ChatGPT where available. Register a trusted workspace and copy its UUID from `GET /api/workspaces`. From the repository root, use the same `TETRASTAR_DATA_DIR` as the backend.

```sh
npm run smoke:codex -- <workspace-uuid>
```

Replace the placeholder with the UUID. The script starts a fresh read-only thread, asks for a fixed reply without tool use, prints event types, checks for `TETRASTAR_OK` and closes the session. Codex may retain the thread. Automated tests use a simulated server and send no real prompts.

## Architecture

Tetrastar is a feature-oriented modular monolith. The frontend and backend depend on the public API of `@tetrastar/blueprints`. The browser communicates with the backend over HTTP, and the backend owns access to local resources.

| Path                                                                   | Responsibility                                                                 |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [frontend/](frontend/)                                                 | React application, startup health check, shared controls and UI playground     |
| [frontend/src/features/workspaces/](frontend/src/features/workspaces/) | Workspace selector, registration forms, in-memory selection and API client     |
| [packages/blueprints/](packages/blueprints/)                           | Blueprint types, graph and template operations, and Zod document validation    |
| [backend/](backend/)                                                   | Fastify composition, health route and static file serving                      |
| [backend/src/modules/blueprints/](backend/src/modules/blueprints/)     | Blueprint routes, application service and SQLite repository                    |
| [backend/src/modules/workspaces/](backend/src/modules/workspaces/)     | Workspace routes, application service, directory validation and SQLite storage |
| [backend/src/modules/codex/](backend/src/modules/codex/)               | Local Codex availability, sessions and execution events                        |
| [e2e/](e2e/)                                                           | Chromium tests against the built application                                   |
| [docs/](docs/)                                                         | Architecture decisions and UI design guidance                                  |
| [.agents/skills/](.agents/skills/)                                     | Project-specific workflows for coding agents                                   |

[ADR 0001](docs/adr/0001-feature-oriented-modular-monolith.md) defines module boundaries and state ownership. [ADR 0002](docs/adr/0002-blueprint-documents.md) describes the versioned blueprint format and editor boundary. [ADR 0003](docs/adr/0003-local-storage.md) describes SQLite and concurrency. For UI work, start with the [design reference](docs/design.md) and [playground examples](frontend/src/app/Playground.tsx).

### Editor state and saving

The blueprints feature owns one editable graph. Its store keeps the server ID and revision alongside a serialized baseline of the name, nodes, links, positions and issued counters. A new draft compares against the initial blank blueprint. Selection, measurements, drag flags, errors and viewport changes do not affect that comparison. Returning to the saved contents clears the change indicator.

Each save captures a detached draft. Success advances the baseline to the submitted contents and records the returned ID and revision. Edits made during the request remain visible and unsaved. The editor serializes document operations and checks the draft generation before accepting a response. Switching after a save requires a clean draft. Opening validates the response before replacing the graph and resetting transient state. Active deletion checks the open revision against the listing as well as the server.

## Technology stack

| Area                           | Tools                                                 |
| ------------------------------ | ----------------------------------------------------- |
| Language and runtime           | TypeScript, Node.js, npm workspaces                   |
| Frontend                       | React, Vite, Tailwind CSS, Base UI, shadcn/ui, Lucide |
| Backend                        | Fastify, `@fastify/static`, `node:sqlite`             |
| Static analysis and formatting | TypeScript, ESLint, Dependency Cruiser, Prettier      |
| Testing and CI                 | Vitest, Playwright, GitHub Actions                    |

The editor uses React Flow for the canvas, Zustand Vanilla with Immer for shared feature state and Fetch for the local JSON API. The browser and server use Zod through the shared blueprint package.

## Development and verification

Run commands from the repository root. Before the first headless browser run, install Chromium with `npx playwright install --only-shell chromium`.

| Command                    | Purpose                                                  |
| -------------------------- | -------------------------------------------------------- |
| `npm run format:check`     | Check formatting without writing files                   |
| `npm run lint`             | Run ESLint with zero warnings allowed                    |
| `npm run typecheck`        | Check all workspaces and root TypeScript files           |
| `npm run check:deps`       | Check import boundaries and runtime cycles               |
| `npm run test:unit`        | Run unit tests                                           |
| `npm run test:integration` | Run integration tests                                    |
| `npm test`                 | Run both Vitest suites                                   |
| `npm run test:e2e`         | Build and run Chromium tests                             |
| `npm run test:e2e:dev`     | Test blueprint writes through the Vite development proxy |
| `npm run check`            | Run all static checks, both Vitest suites and the build  |
| `npm run verify`           | Run `check` and both Chromium suites                     |

## Engineering practices

- **Continuous integration.** The [Quality workflow](.github/workflows/quality.yml) runs `npm run verify` on pushes and pull requests. It uploads available Playwright reports and test results when verification fails.
- **Architectural enforcement.** [Dependency Cruiser](.dependency-cruiser.js) checks resolved imports across workspaces and modules. [ESLint](eslint.config.js) restricts direct store access, public exports and HTTP calls. Reviewers check that each piece of state has one owner.
- **Runtime verification.** Fastify injection defaults to in-memory SQLite. Persistence tests create and remove unique temporary directories. Playwright starts the production build with a fresh temporary SQLite directory per server run. The [test launcher](e2e/server.mjs) creates an isolated database and removes its directory on exit. Use distinct document names across parallel scenarios. Run `npm run test:e2e -- e2e/documents.spec.ts` for the document workflows and inspect the screenshots under `test-results/`. The [smoke test](e2e/smoke.spec.ts) checks the health response and visible connection status, and fails on browser or network errors. Changes to other behavior need their own direct checks.

## Repository-local agent skills

[AGENTS.md](AGENTS.md) describes how coding agents should work in this repository. Four local skills cover specific tasks.

| Skill                                                        | Responsibility                                                                                      |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| [architect](.agents/skills/architect/SKILL.md)               | Compare designs and define ownership, interfaces and failure handling before substantial changes.   |
| [correct](.agents/skills/correct/SKILL.md)                   | Investigate recurring mistakes and choose a targeted constraint or regression test to prevent them. |
| [review-changes](.agents/skills/review-changes/SKILL.md)     | Review diffs for defects, architectural drift and missing behavioral coverage.                      |
| [verify-tetrastar](.agents/skills/verify-tetrastar/SKILL.md) | Select checks, exercise the application and collect evidence when tests fail.                       |

## Acknowledgements

[Lauren Tan (@poteto)](https://github.com/poteto) and her [pstack project](https://github.com/cursor/plugins/tree/main/pstack) inspired Tetrastar’s approach to agent-assisted engineering. The local skills adapt her ideas about architectural design, preventing recurring mistakes and verifying behavior at runtime to Tetrastar and Codex.

You can also find Lauren on [X (@poteto)](https://x.com/poteto).

## License

Tetrastar is licensed under the [GNU Affero General Public License, version 3 only](LICENSE).
