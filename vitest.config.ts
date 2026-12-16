import { configDefaults, defineConfig } from "vitest/config";

const integration =
  "{frontend,backend,packages/blueprints}/**/*.integration.test.{ts,tsx}";

export default defineConfig({
  resolve: { conditions: ["development", "node"] },
  test: {
    allowOnly: false,
    isolate: true,
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: [
            "{frontend,backend,packages/blueprints}/**/*.test.{ts,tsx}",
          ],
          exclude: [...configDefaults.exclude, integration],
        },
      },
      {
        extends: true,
        test: { name: "integration", include: [integration] },
      },
    ],
  },
});
