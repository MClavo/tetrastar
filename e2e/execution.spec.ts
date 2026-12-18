import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { collectErrors } from "./errors.js";

test("runs a saved blueprint and follows progress through the simulated Codex backend", async ({
  page,
  request,
}, testInfo) => {
  const errors = collectErrors(page);
  const original = await realpath(
    await mkdtemp(join(tmpdir(), "tetrastar-e2e-run-")),
  );
  const directory = join(original, "moved");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const canvas = page.getByRole("region", { name: "Blueprint canvas" });
  const field = (name: string) =>
    page.getByRole("textbox", { name, exact: true });
  const select = (name: string) =>
    canvas.getByRole("group", { name, exact: true }).press("Enter");
  async function connect(source: string, target: string) {
    await select(source);
    await button("Connect to").press("Enter");
    await page
      .getByRole("menuitem", { name: target, exact: true })
      .press("Enter");
  }
  try {
    await mkdir(directory);
    const registered = await request.post("/api/workspaces", {
      data: { name: "Execution workspace", rootPath: original },
    });
    expect(registered.status()).toBe(201);
    const location = registered.headers().location;
    if (!location) throw new Error("Missing registration location");
    await page.goto("/");
    const selector = page.getByRole("button", { name: /^Workspace: / });
    const workspace = page.getByRole("menuitemradio", {
      name: "Execution workspace",
      exact: true,
    });
    await selector.click();
    await workspace.click();

    await field("Blueprint name").fill("Simulated execution");
    await button("Add Input").click();
    await button("Add variable").click();
    await field("Variable name").fill("task");
    await page.getByRole("checkbox", { name: "Required" }).check();
    await button("Save variable").click();

    await button("Add variable").click();
    await field("Variable name").fill("style");
    await page.getByRole("checkbox", { name: "Use default value" }).check();
    await field("Default value").fill("Brief");
    await button("Save variable").click();

    await button("Add Codex").click();
    await field("Prompt").fill("{{input_1.style}} review {{input_1.task}}");
    await button("Add Output").click();
    await field("Output template").fill("Result\n{{codex_1.output}}");
    await connect("Input", "Codex");
    await connect("Codex", "Output");

    await button("Run").click();
    const save = page.getByRole("dialog", { name: "Save before running" });
    await expect(save).toBeVisible();
    await save.getByRole("button", { name: "Save and continue" }).click();
    const form = page.getByRole("dialog", { name: "Run blueprint" });
    await expect(
      form.getByText("Simulated execution · Revision 1"),
    ).toBeVisible();
    await expect(form.getByText("Execution workspace")).toBeVisible();
    await expect(form.getByText(original, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    const updated = await request.put(location, {
      data: {
        name: "Execution workspace",
        rootPath: directory,
        expectedRevision: 1,
      },
    });
    expect(updated.status()).toBe(200);
    await selector.click();
    await expect(workspace).toContainText(directory);
    await page.keyboard.press("Escape");
    await expect(selector).toHaveAccessibleName("Workspace: No workspace");
    await button("Run").click();
    await expect(
      form.getByRole("button", { name: "Start execution" }),
    ).toBeDisabled();
    await page.keyboard.press("Escape");
    await selector.click();
    await workspace.click();
    await button("Run").click();
    await expect(form.getByText(directory, { exact: true })).toBeVisible();
    await expect(form.getByRole("textbox", { name: "style" })).toHaveValue(
      "Brief",
    );
    await form.getByRole("button", { name: "Start execution" }).click();
    await expect(form.getByText("Enter a nonblank value.")).toBeVisible();
    await form.getByRole("textbox", { name: /^task/ }).fill("quarterly report");
    await form.getByRole("button", { name: "Start execution" }).click();

    const details = page.getByRole("dialog", {
      name: "Execution",
      exact: true,
    });
    const steps = details
      .getByRole("list", { name: "Node progress" })
      .getByRole("listitem");
    await expect(steps.nth(1)).toContainText("Running");
    await expect(steps.nth(2)).toContainText("Pending");
    await page.screenshot({
      path: testInfo.outputPath("execution-running.png"),
    });
    await details
      .getByRole("button", { name: "Close", exact: true })
      .last()
      .click();
    await expect(
      canvas
        .getByRole("group", { name: "Codex", exact: true })
        .getByText("Running"),
    ).toBeVisible();
    await field("Blueprint name").fill("Edited during execution");
    await expect(canvas.getByText("Running")).toHaveCount(0);
    await writeFile(join(directory, "release-execution"), "");
    await button("View run").click();
    const result = details.getByRole("region", { name: "Final output" });
    await expect(result.locator("pre")).toHaveJSProperty(
      "textContent",
      "Result\nBrief review quarterly report",
    );
    await expect(steps.getByText("Completed")).toHaveCount(3);
    await page.setViewportSize({ width: 800, height: 720 });
    await page.screenshot({
      path: testInfo.outputPath("execution-result.png"),
    });
    expect(errors).toEqual([]);
  } finally {
    await writeFile(join(directory, "release-execution"), "").catch(() => {});
    await rm(original, { recursive: true, force: true });
  }
});

test("clears canvas badges when an execution disappears and starts another run", async ({
  page,
  request,
}) => {
  const directory = await realpath(
    await mkdtemp(join(tmpdir(), "tetrastar-e2e-missing-run-")),
  );
  const release = join(directory, "release-execution");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const canvas = page.getByRole("region", { name: "Blueprint canvas" });
  const details = page.getByRole("dialog", { name: "Execution", exact: true });
  const started = () =>
    page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().endsWith("/api/executions"),
    );
  let pollStatus = 200;
  await page.route("**/api/executions/*", async (route) => {
    if (pollStatus === 200) return route.continue();
    if (pollStatus === 503) return route.fulfill({ status: 503 });
    await route.fulfill({
      status: 404,
      json: {
        code: "execution_missing",
        message: "Execution is no longer available.",
      },
    });
  });

  try {
    const registered = await request.post("/api/workspaces", {
      data: { name: "Missing run workspace", rootPath: directory },
    });
    expect(registered.status()).toBe(201);
    await page.goto("/");
    await page.getByRole("button", { name: /^Workspace: / }).click();
    await page
      .getByRole("menuitemradio", { name: "Missing run workspace" })
      .click();
    await button("Add Input").click();
    await button("Add Codex").click();
    await page
      .getByRole("textbox", { name: "Prompt", exact: true })
      .fill("Review");
    await button("Add Output").click();
    await page
      .getByRole("textbox", { name: "Output template", exact: true })
      .fill("{{codex_1.output}}");
    for (const [source, target] of [
      ["Input", "Codex"],
      ["Codex", "Output"],
    ] as const) {
      await canvas
        .getByRole("group", { name: source, exact: true })
        .press("Enter");
      await button("Connect to").press("Enter");
      await page
        .getByRole("menuitem", { name: target, exact: true })
        .press("Enter");
    }

    await button("Run").click();
    await button("Save and continue").click();
    const first = started();
    await button("Start execution").click();
    const response = await first;
    expect(response.status()).toBe(202);
    await expect(
      details.getByRole("status", { name: "Execution status" }),
    ).toHaveText("Running");
    await page.keyboard.press("Escape");
    await expect(canvas.getByText("Running", { exact: true })).toBeVisible();

    pollStatus = 503;
    await button("View run").click();
    await expect(details.getByRole("alert")).toHaveText(
      "Could not refresh execution status.",
    );
    await expect(
      details.getByRole("status", { name: "Execution status" }),
    ).toHaveText("Running");
    await page.keyboard.press("Escape");
    await expect(canvas.getByText("Running", { exact: true })).toBeVisible();
    await button("View run").click();

    pollStatus = 404;
    await button("Retry status").click();
    await expect(details.getByRole("alert")).toHaveText(
      "Execution is no longer available.",
    );
    await expect(
      details.getByRole("status", { name: "Execution status" }),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(button("Run")).toBeEnabled();
    await expect(canvas.getByText("Running", { exact: true })).toHaveCount(0);
    await expect(canvas.getByText("Completed", { exact: true })).toHaveCount(0);

    // Let the simulated backend release its execution slot before starting again.
    await writeFile(release, "");
    const location = response.headers().location;
    if (!location) throw new Error("Missing execution location");
    await expect
      .poll(async (): Promise<unknown> => (await request.get(location)).json())
      .toMatchObject({ status: "completed" });
    pollStatus = 200;
    await button("Run").click();
    const next = started();
    await button("Start execution").click();
    expect((await next).status()).toBe(202);
    await expect(
      details.getByRole("status", { name: "Execution status" }),
    ).toHaveText("Completed");
  } finally {
    await writeFile(release, "").catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
});
