import { test, expect } from "@playwright/test";
import { collectErrors } from "./errors.js";

test("configure a parameterized chain and recover disconnected references", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1536, height: 864 });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const select = (name: string) =>
    page
      .getByRole("region", { name: "Blueprint canvas" })
      .getByRole("group", { name, exact: true })
      .press("Enter");
  const field = (name: string) =>
    page.getByRole("textbox", { name, exact: true });
  const variable = field("Variable name");
  const prompt = field("Prompt");
  const output = field("Output template");
  const warning = page.getByText(/Unresolved reference/);
  await button("Add Input").click();
  await button("Add variable").click();
  await variable.fill("1bad");
  await expect(button("Save variable")).toBeDisabled();
  await variable.fill("task");
  await field("Description").fill("What should be reviewed?");
  await page.getByRole("checkbox", { name: "Required" }).check();
  await button("Save variable").click();
  await button("Add variable").click();
  await variable.fill("task");
  await expect(page.getByText(/already has a variable/)).toBeVisible();
  await expect(button("Save variable")).toBeDisabled();
  await variable.fill("requirements");
  await page.getByRole("checkbox", { name: "Use default value" }).check();
  await field("Default value").fill("Keep it short");
  await button("Save variable").click();
  await button("Edit requirements").click();
  await expect(field("Default value")).toHaveValue("Keep it short");
  await button("Cancel").click();
  await page.screenshot({ path: test.info().outputPath("variables.png") });
  await button("Add Codex").click();
  await field("Name").fill("Review");
  await button("Add Codex").click();
  await field("Name").fill("Summarize");
  await button("Add Output").click();
  async function connect(source: string, target: string) {
    await select(source);
    await button("Connect to").press("Enter");
    await page
      .getByRole("menuitem", { name: target, exact: true })
      .press("Enter");
    await expect(field("Name")).toBeFocused();
  }
  await connect("Input", "Review");
  await connect("Review", "Summarize");
  await connect("Summarize", "Output");
  async function insert(key: string) {
    await button("Insert reference").press("Enter");
    await page.getByRole("menuitem", { name: key, exact: true }).press("Enter");
  }
  await select("Review");
  await prompt.fill("Review .");
  await prompt.press("ArrowLeft");
  await insert("input_1.task");
  await expect(prompt).toBeFocused();
  await prompt.press("!");
  await expect(prompt).toHaveValue("Review {{input_1.task}}!.");
  await select("Summarize");
  await prompt.fill("Summarize ");
  await insert("codex_1.output");
  await expect(prompt).toHaveValue("Summarize {{codex_1.output}}");
  await select("Output");
  await output.fill("Result: ");
  await insert("codex_2.output");
  const text = "Result: {{codex_2.output}}";
  await expect(output).toHaveValue(text);
  await select("Summarize");
  await field("Name").fill("Summary");
  await select("Output");
  await expect(output).toHaveValue(text);
  await expect(warning).toHaveCount(0);
  await button("Insert reference").click();
  await expect(page.getByRole("menuitem")).toHaveText([
    "input_1.task",
    "input_1.requirements",
    "codex_1.output",
    "codex_2.output",
  ]);
  await page.screenshot({
    animations: "disabled",
    path: test.info().outputPath("references.png"),
  });
  await page.keyboard.press("Escape");
  await select("Summary to Output");
  await button("Delete connection").click();
  await select("Output");
  await expect(warning).toHaveText("Unresolved reference: {{codex_2.output}}");
  await expect(output).toHaveValue(text);
  await page.setViewportSize({ width: 1024, height: 680 });
  await button("Fit graph").click();
  await expect(page.getByText(/%$/)).not.toHaveText("100%");
  await page.screenshot({ path: test.info().outputPath("unresolved.png") });
  await connect("Summary", "Output");
  await select("Output");
  await expect(output).toHaveValue(text);
  await expect(warning).toHaveCount(0);
  await select("Input");
  await button("Edit task").click();
  await variable.fill("request");
  await button("Save variable").click();
  await select("Review");
  await expect(warning).toContainText("input_1.task");
  await expect(prompt).toHaveValue("Review {{input_1.task}}!.");
  await select("Input");
  await button("Remove request").click();
  await expect(button("Add variable")).toBeFocused();
  await select("Review");
  await button("Insert reference").click();
  await expect(page.getByRole("menuitem")).toHaveText(["input_1.requirements"]);
  expect(errors).toEqual([]);
});
