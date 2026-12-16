import { expect, test } from "vitest";
import { buildApp } from "../src/app/app.ts";

test("GET /api/health reports a healthy server", async ({ onTestFinished }) => {
  const app = buildApp();
  onTestFinished(() => app.close());
  const response = await app.inject({ method: "GET", url: "/api/health" });
  expect(response.statusCode).toBe(200);
  expect(response.headers["content-type"]).toMatch(/^application\/json\b/);
  expect(response.json()).toEqual({ status: "ok" });
});
