import { defineConfig } from "@playwright/test";
import production from "./playwright.config.js";

const apiPort = process.env.E2E_DEV_API_PORT ?? "5175";
const frontendPort = process.env.E2E_DEV_FRONTEND_PORT ?? "5176";
const apiURL = "http://127.0.0.1:" + apiPort;
const baseURL = "http://127.0.0.1:" + frontendPort;
const shutdown = { signal: "SIGTERM", timeout: 5000 } as const;

export default defineConfig({
  ...production,
  testIgnore: [],
  testMatch: "**/*.dev.spec.ts",
  outputDir: "test-results/development",
  reporter: "list",
  use: { ...production.use, baseURL },
  webServer: [
    {
      command: "node --conditions=development backend/src/app/server.ts",
      url: apiURL + "/api/health",
      reuseExistingServer: false,
      gracefulShutdown: shutdown,
      env: { NODE_ENV: "test", PORT: apiPort },
    },
    {
      command: "npm run dev -w frontend",
      url: baseURL + "/api/health",
      reuseExistingServer: false,
      gracefulShutdown: shutdown,
      env: {
        NODE_ENV: "development",
        PORT: apiPort,
        FRONTEND_PORT: frontendPort,
      },
    },
  ],
});
