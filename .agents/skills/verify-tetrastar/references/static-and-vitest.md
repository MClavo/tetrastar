# Static checks and Vitest

Use the smallest relevant static check for documentation or structural changes. Use focused unit tests for domain or state behavior and integration tests for API or persistence behavior.

Available commands:

- `npm run format:check`
- `npm run lint`
- `npm run typecheck`
- `npm run check:deps`
- `npm run test:unit`
- `npm run test:integration`

Pass relevant file paths or test filters where supported. Follow existing fixtures, Fastify injection and teardown patterns. Reuse existing test helpers without changing unrelated behavior.

Some Codex integration fixtures require local subprocess execution and loopback connections. If a sandbox restriction prevents these operations, follow the applicable permission policy instead of repeatedly retrying or changing application behavior.
