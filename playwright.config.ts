import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:5174";
export default defineConfig({
  testDir: "./e2e",
  use: { baseURL, trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: {
    command: "npm run dev",
    url: baseURL + "/api/health",
    env: { PORT: "3100", FRONTEND_PORT: "5174" },
  },
});
