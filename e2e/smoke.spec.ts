import { expect, test } from "@playwright/test";

test("the built frontend connects to the healthy backend", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  page.on("requestfailed", (request) => {
    errors.push(`${request.url()} ${request.failure()?.errorText}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });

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
