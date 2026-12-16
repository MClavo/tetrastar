import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { include: ["{frontend,backend}/**/*.test.{ts,tsx}"] },
});
