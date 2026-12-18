import { execFile } from "node:child_process";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectErrors } from "./errors.js";
import { expect, test } from "@playwright/test";

test("the built frontend connects to the healthy backend", async ({ page }) => {
  const errors = collectErrors(page);
  const health = page.waitForResponse("/api/health");
  const document = await page.goto("/");
  expect(document?.status()).toBe(200);
  await expect(page).toHaveTitle("Tetrastar");
  await expect(
    page.getByRole("main").getByRole("heading", {
      name: "Tetrastar",
      level: 1,
      exact: true,
    }),
  ).toBeVisible();
  const response = await health;
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
  const status = page.getByRole("status");
  await expect(status).toBeVisible();
  await expect(status).toHaveText("Backend connected");
  expect(errors).toEqual([]);
});

test("the production CLI starts without UI and shuts down on SIGTERM", async ({
  request,
}) => {
  const directory = await mkdtemp(join(tmpdir(), "tetrastar-cli-"));
  const dataDirectory = join(directory, "data");
  const { promise: exited, resolve: recordExit } =
    Promise.withResolvers<Error | null>();
  const server = execFile(
    process.execPath,
    ["backend/dist/app/server.js"],
    {
      timeout: 10_000,
      killSignal: "SIGKILL",
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: "0",
        TETRASTAR_DATA_DIR: dataDirectory,
      },
    },
    (error) => recordExit(error),
  );
  let output = "";
  let address = "";
  server.stdout?.on("data", (chunk: Buffer) => {
    output += chunk.toString();
    address =
      output.match(/Tetrastar listening on (http:\/\/127\.0\.0\.1:\d+)/)?.[1] ??
      "";
  });

  try {
    await expect.poll(() => address).not.toBe("");
    const health = await request.get(address + "/api/health");
    expect(health.ok()).toBe(true);
    expect(await health.json()).toEqual({ status: "ok" });
    expect((await request.get(address + "/")).status()).toBe(404);
    await access(join(dataDirectory, "blueprints.sqlite"));

    expect(server.kill("SIGTERM")).toBe(true);
    expect(await exited).toBeNull();
  } finally {
    server.kill("SIGKILL");
    await exited;
    await rm(directory, { recursive: true, force: true });
  }
});
