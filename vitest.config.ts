import { configDefaults, defineConfig } from "vitest/config";

const integration = "{frontend,backend}/**/*.integration.test.{ts,tsx}";

export default defineConfig({
  test: {
    allowOnly: false,
    isolate: true,
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["{frontend,backend}/**/*.test.{ts,tsx}"],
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
