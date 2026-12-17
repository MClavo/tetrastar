import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { collectErrors } from "./errors.js";

test("creates, updates and deletes a blueprint through the Vite proxy", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const name = "Development " + randomUUID();
  const button = (label: string) =>
    page.getByRole("button", { name: label, exact: true });
  const title = page.getByRole("textbox", { name: "Blueprint name" });
  const saved = page.getByText("Saved", { exact: true });
  await page.goto("/");
  await expect(page.getByText("Backend connected")).toBeVisible();
  await title.fill(name);
  await button("Save").click();
  await expect(saved).toBeVisible();
  await title.fill(name + " revised");
  await button("Save").click();
  await expect(saved).toBeVisible();
  await page.reload();
  await expect(page.getByText("Backend connected")).toBeVisible();
  await button("Blueprints").click();
  const open = button("Open " + name + " revised");
  await expect(open).toContainText("Revision 2");
  await open.click();
  await expect(title).toHaveValue(name + " revised");
  await button("Blueprints").click();
  await button("Delete " + name + " revised").click();
  await button("Delete").click();
  await expect(
    page.getByRole("heading", { name: "Saved blueprints" }),
  ).toBeVisible();
  await expect(page.getByText("No saved blueprints yet.")).toBeVisible();
  await button("Close").click();
  await expect(title).toHaveValue("Untitled blueprint");
  // React StrictMode runs the health effect cleanup before mounting it again.
  const abortedHealth =
    new URL("/api/health", page.url()).href + " net::ERR_ABORTED";
  expect(errors.filter((error) => error !== abortedHealth)).toEqual([]);
});
