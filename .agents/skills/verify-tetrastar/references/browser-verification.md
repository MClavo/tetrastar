# Interactive browser verification

Prefer `playwright-cli` over browser MCP tools or temporary scripts for exploratory testing and visual inspection.

Use an isolated application server and a unique named browser session:

```sh
playwright-cli -s=tetrastar-verify open http://127.0.0.1:5174
playwright-cli -s=tetrastar-verify snapshot
playwright-cli -s=tetrastar-verify screenshot
playwright-cli -s=tetrastar-verify close
```

Use the actual server port and a session name unique to the task. Reuse the browser session throughout verification.

- Use snapshot references to interact with controls.
- Prefer accessibility snapshots for structural and behavioral checks.
- Capture and inspect screenshots when visual validation is required.
- Inspect console messages and network requests only when relevant.
- Use `playwright-cli --help` when additional commands are needed.
- If the CLI is unavailable, fall back to existing Playwright Test infrastructure.

Never attach to or close the user's browser sessions. Close only browser sessions and servers started for the current task.

## Development-only UI playground

Vite excludes the playground from production.

Start an isolated frontend server with `npm run dev -w frontend`. Use a free `FRONTEND_PORT` if necessary.

Open `http://127.0.0.1:5173/?ui` with Playwright CLI, substituting the actual port. Exercise affected controls and compare visual and keyboard behavior with the relevant sections of `docs/design.md`.
