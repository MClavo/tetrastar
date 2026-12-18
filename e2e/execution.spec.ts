import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { collectErrors } from "./errors.js";

test("runs a saved blueprint and follows progress through the simulated Codex backend", async ({
  page,
  request,
}, testInfo) => {
  const errors = collectErrors(page);
  const directory = await realpath(
    await mkdtemp(join(tmpdir(), "tetrastar-e2e-run-")),
  );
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
    const registered = await request.post("/api/workspaces", {
      data: { name: "Execution workspace", rootPath: directory },
    });
    expect(registered.status()).toBe(201);
    await page.goto("/");
    await page.getByRole("button", { name: /^Workspace: / }).click();
    await page
      .getByRole("menuitemradio", { name: "Execution workspace", exact: true })
      .click();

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
    await rm(directory, { recursive: true, force: true });
  }
});
