import { expect, test } from "@playwright/test";

test("the frontend reaches the backend through Vite", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Tetrastar" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Backend connected");
});
