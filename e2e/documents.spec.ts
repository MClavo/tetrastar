import { test, expect, type Page } from "@playwright/test";
import { collectErrors } from "./errors.js";

function controls(page: Page) {
  return {
    button: (name: string) => page.getByRole("button", { name, exact: true }),
    group: (name: string) => page.getByRole("group", { name, exact: true }),
    field: (name: string) => page.getByRole("textbox", { name, exact: true }),
    title: page.getByLabel("Blueprint name"),
    saved: page.getByText("Saved", { exact: true }),
    dialog: page.getByRole("dialog"),
  };
}

test("save, reopen, revise and delete a connected blueprint", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const { button, group, field, title, saved, dialog } = controls(page);
  await page.setViewportSize({ width: 1536, height: 864 });
  await page.goto("/");
  await button("New blueprint").click();
  await title.fill("Release review");
  await button("Add Input").click();
  await button("Add variable").click();
  await field("Variable name").fill("topic");
  await page.getByRole("checkbox", { name: "Use default value" }).check();
  await field("Default value").fill("Changelog");
  await button("Save variable").click();
  await button("Add Codex").click();
  await field("Prompt").fill("Review {{input_1.topic}}");
  await button("Add Output").click();
  await field("Output template").fill("Notes {{codex_1.output}}");
  await button("Add Codex").click();
  await button("Delete node").click();
  for (const [source, target] of [
    ["Input", "Codex"],
    ["Codex", "Output"],
  ] as const) {
    await group(source).press("Enter");
    await button("Connect to").click();
    await page.getByRole("menuitem", { name: target, exact: true }).click();
  }
  await group("Codex").press("ArrowUp");
  const nodes = page.locator(".react-flow__node");
  const layout = () =>
    nodes.evaluateAll((items) =>
      items.map((el) => [
        el.getAttribute("data-id"),
        el instanceof HTMLElement ? el.style.transform : null,
      ]),
    );
  const before = await layout();
  expect(before).toHaveLength(3);
  await page.keyboard.press("Control+s");
  await expect(saved).toBeVisible();
  await page.reload();
  await button("Blueprints").click();
  await expect(button("Open Release review")).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath("library.png"),
    animations: "disabled",
  });
  await button("Open Release review").click();
  await expect(saved).toBeVisible();
  await expect(group("Input to Codex")).toBeAttached();
  await expect(group("Codex to Output")).toBeAttached();
  await expect.poll(layout).toEqual(before);
  await expect(page.getByText("Nothing selected")).toBeVisible();
  await group("Input").click();
  await button("Edit topic").click();
  await expect(field("Default value")).toHaveValue("Changelog");
  await button("Cancel").click();
  await group("Output").click();
  await expect(field("Output template")).toHaveValue(
    "Notes {{codex_1.output}}",
  );
  await group("Codex").click();
  await expect(field("Prompt")).toHaveValue("Review {{input_1.topic}}");
  await button("Zoom out").click();
  await expect(saved).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("reopened.png") });
  await button("Add Codex").click();
  await expect(page.getByText("codex_3", { exact: true })).toBeVisible();
  await title.fill("Reviewed release");
  await button("Save").click();
  await expect(saved).toBeVisible();
  await button("Blueprints").click();
  await button("Delete Reviewed release").click();
  await expect(dialog).toContainText("Permanently delete");
  await button("Delete").click();
  await expect(dialog).toHaveText(/Saved blueprints/);
  await expect(dialog.getByText("Loading blueprints…")).toHaveCount(0);
  await expect(button("Open Reviewed release")).toHaveCount(0);
  await button("Close").click();
  await expect(title).toHaveValue("Untitled blueprint");
  await expect(nodes).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("cancel, retry a failed transition save and discard only on request", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const { button, title, dialog, field } = controls(page);
  await page.setViewportSize({ width: 1024, height: 680 });
  await page.goto("/");
  await title.fill("Retry draft");
  await button("Add Codex").click();
  await field("Prompt").fill("Keep this");
  const warning = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const prompt = await warning;
  expect(prompt.type()).toBe("beforeunload");
  await prompt.dismiss();
  await button("New blueprint").click();
  await button("Cancel").click();
  await expect(field("Prompt")).toHaveValue("Keep this");
  await page.route(
    "**/api/blueprints",
    (route) => route.fulfill({ status: 500 }),
    { times: 1 },
  );
  await button("New blueprint").click();
  await page.screenshot({
    path: test.info().outputPath("changes.png"),
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toContainText("Your draft is still open");
  await button("Back to editor").click();
  await expect(field("Prompt")).toHaveValue("Keep this");
  await button("New blueprint").click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(title).toHaveValue("Untitled blueprint");
  await title.fill("Temporary");
  await button("Blueprints").click();
  await button("Open Retry draft").click();
  await button("Discard").click();
  await expect(title).toHaveValue("Retry draft");
  await page.getByRole("group", { name: "Codex", exact: true }).click();
  await expect(field("Prompt")).toHaveValue("Keep this");
  expect(errors.sort()).toEqual([
    expect.stringMatching(/^500 http:\/\/127\.0\.0\.1:\d+\/api\/blueprints$/),
    expect.stringMatching(/^Failed to load resource: .*500/),
  ]);
});
