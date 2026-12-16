import { test, expect, type Locator } from "@playwright/test";
import { collectErrors } from "./errors.js";

async function boundsOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw Error("Element has no bounds");
  return box;
}

async function center(locator: Locator) {
  const box = await boundsOf(locator);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("edit a sequential draft on the canvas", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const element = (name: string) =>
    page.getByRole("group", { name, exact: true });
  const input = element("Input"),
    codex = element("Codex"),
    output = element("Output");
  const canvas = page.locator(".react-flow__pane");
  await expect(page.getByText("In-memory draft")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Backend connected");
  await page.screenshot({ path: test.info().outputPath("empty.png") });
  await page.getByLabel("Blueprint name").fill("Release notes");
  await button("Add Input").press("Enter");
  await button("Add Codex").click();
  await button("Add Output").dragTo(canvas, {
    targetPosition: { x: 620, y: 332 },
  });
  await expect(output).toBeVisible();
  const before = await center(codex);
  await page.mouse.move(before.x, before.y);
  await page.mouse.down();
  await page.mouse.move(before.x, before.y - 100, { steps: 10 });
  await page.mouse.up();
  await expect
    .poll(async () => (await center(codex)).y)
    .toBeLessThan(before.y - 80);
  async function link(from: Locator, to: Locator) {
    await from
      .getByLabel("Outgoing port")
      .dragTo(to.getByLabel("Incoming port"));
  }
  await link(input, codex);
  await expect(element("Input to Codex")).toBeVisible();
  await link(codex, output);
  await expect(element("Codex to Output")).toBeVisible();
  await codex.click();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("Draft notes");
  const prompt = page.getByLabel("Prompt", { exact: true });
  await prompt.fill("Summarize the changes for this release.!");
  await prompt.press("Backspace");
  await prompt.press("Delete");
  await expect(prompt).toHaveValue("Summarize the changes for this release.");
  const configured = element("Draft notes");
  await expect(configured).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("editor.png") });
  await link(input, configured);
  await expect(page.getByRole("alert")).toContainText("already connected");
  const edges = page.locator(".react-flow__edge");
  await expect(edges).toHaveCount(2);
  await button("Dismiss error").click();
  const origin = await center(input);
  await page.mouse.move(350, 180);
  await page.mouse.down();
  await page.mouse.move(400, 200, { steps: 10 });
  await page.mouse.up();
  await expect
    .poll(async () => (await center(input)).x)
    .toBeGreaterThan(origin.x + 35);
  await button("Zoom in").click();
  await expect(page.getByText("120%")).toBeVisible();
  await button("Zoom out").click();
  await expect(page.getByText("100%")).toBeVisible();
  await page.setViewportSize({ width: 1600, height: 900 });
  await button("Fit graph").click();
  await expect(page.getByText("125%")).toBeVisible();
  await expect(output).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath("wide.png") });
  await configured.click();
  await expect(prompt).toHaveValue("Summarize the changes for this release.");
  await button("Delete node").click();
  await expect(edges).toHaveCount(0);
  await expect(configured).toHaveCount(0);
  await expect(input).toBeVisible();
  await expect(output).toBeVisible();
  await input.press("Enter");
  await button("Connect to").press("Enter");
  await page.getByRole("menuitem", { name: "Output" }).press("Enter");
  const edge = element("Input to Output");
  await edge.press("Enter");
  await button("Delete connection").click();
  await expect(edges).toHaveCount(0);
  await output.click();
  await page.keyboard.press("Delete");
  await expect(output).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Build your blueprint")).toBeVisible();
  await expect(page.getByLabel("Blueprint name")).toHaveValue(
    "Untitled blueprint",
  );
  expect(errors).toEqual([]);
});

test("keyboard connections offer distinct legal targets and preserve focus", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const group = (name: string) =>
    page.getByRole("group", { name, exact: true });
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  const canvas = page.getByRole("region", { name: "Blueprint canvas" });
  const connect = button("Connect to");
  for (let i = 0; i < 3; i++) await button("Add Codex").click();
  await button("Add Output").click();
  await group("Codex (1)").press("Enter");
  await page.keyboard.press("ArrowUp");
  await connect.press("Enter");
  const items = page.getByRole("menuitem");
  await expect(items).toHaveText(["Codex (2)", "Codex (3)", "Output"]);
  await page.keyboard.press("ArrowDown");
  for (const key of ["Backspace", "Delete"]) {
    await page.keyboard.press(key);
    await expect(group("Codex (1)")).toBeVisible();
    await expect(page.getByRole("menu")).toBeVisible();
  }
  await items.first().press("Enter");
  await expect(name).toBeFocused();
  await expect(group("Codex (1) to Codex (2)")).toBeVisible();
  await group("Codex (2)").press("Enter");
  await connect.press("Enter");
  await expect(items).toHaveText(["Codex (3)", "Output"]);
  await items.first().press("Enter");
  await expect(name).toBeFocused();
  await group("Codex (3)").press("Enter");
  await connect.press("Enter");
  await expect(items).toHaveText(["Output"]);
  await page.keyboard.press("Escape");
  await expect(connect).toBeFocused();
  await button("Delete node").press("Enter");
  await expect(canvas).toBeFocused();
  await group("Codex (1) to Codex (2)").press("Enter");
  await button("Delete connection").press("Enter");
  await expect(canvas).toBeFocused();
  await group("Codex (1)").press("Enter");
  await page.keyboard.press("Tab");
  await expect(group("Codex (2)")).toBeFocused();
  await page.keyboard.press("Delete");
  await expect(group("Codex (1)")).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Backspace");
  await expect(canvas).toBeFocused();
  await expect(group("Codex")).toBeVisible();
  expect(errors).toEqual([]);
});

test("inspect a four-node chain with long values and adjustable panels", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1536, height: 864 });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const group = (name: string) =>
    page.getByRole("group", { name, exact: true });
  const canvas = page.getByRole("region", { name: "Blueprint canvas" });
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  const prompt = page.getByLabel("Prompt", { exact: true });
  await page.getByLabel("Blueprint name").fill("Release notes");
  await page.getByText("In-memory draft").hover();
  await expect(page.getByRole("tooltip")).toContainText("clears your draft");
  await expect(button("Fit graph")).toBeDisabled();
  await button("Add input node").press("Enter");
  await expect(group("Input")).toBeVisible();
  await expect(canvas).toBeFocused();
  await button("Add Codex").click();
  await name.fill("Review changes");
  await prompt.fill("Find the most important changes in the commit history.");
  await button("Add Codex").click();
  await name.fill("Write summary");
  await prompt.fill(
    "Write a concise release note for each change. Group the notes by feature.",
  );
  await button("Add Output").click();
  const chain = ["Input", "Review changes", "Write summary", "Output"];
  for (const [i, source] of chain.entries()) {
    const target = chain[i + 1];
    if (!target) break;
    await group(source)
      .getByLabel("Outgoing port")
      .dragTo(group(target).getByLabel("Incoming port"));
    // A horizontal SVG path has zero bounding-box height. Hit-test its stroke.
    const from = await center(group(source).getByLabel("Outgoing port"));
    const to = await center(group(target).getByLabel("Incoming port"));
    await page.mouse.click((from.x + to.x) / 2, (from.y + to.y) / 2);
    await expect(group(`${source} to ${target}`)).toBeFocused();
    await expect(button("Delete connection")).toBeVisible();
  }
  await group("Write summary").click();
  await expect(prompt).toHaveValue(/Write a concise/);
  await page.screenshot({ path: test.info().outputPath("chain.png") });
  const longName = "Review" + "VeryLongName".repeat(24);
  const longPrompt =
    "Review these changes carefully.\n" + "unbroken".repeat(300);
  const original = await boundsOf(group("Write summary"));
  await page.getByLabel("Blueprint name").fill(longName);
  await name.fill(longName);
  await prompt.fill(longPrompt);
  const longNode = group(longName);
  await expect(longNode).toBeVisible();
  await expect(longNode).toContainText("unbroken");
  await expect(group(`Review changes to ${longName}`)).toBeAttached();
  expect(await boundsOf(longNode)).toEqual(original);
  expect(await prompt.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(
    true,
  );
  await page.setViewportSize({ width: 1024, height: 680 });
  await button("Fit graph").click();
  const bounds = await boundsOf(canvas);
  for (const node of [
    group("Input"),
    group("Review changes"),
    longNode,
    group("Output"),
  ]) {
    const box = await boundsOf(node);
    expect(box.x).toBeGreaterThan(bounds.x + 16);
    expect(box.x + box.width).toBeLessThan(bounds.x + bounds.width - 16);
    expect(box.y).toBeGreaterThan(bounds.y);
    expect(box.y + box.height).toBeLessThan(bounds.y + bounds.height);
  }
  await expect(prompt).toHaveValue(longPrompt);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(1024);
  await page.screenshot({ path: test.info().outputPath("compact.png") });

  await button("Inspector").press("Enter");
  await button("Node library").press("Enter");
  await expect(prompt).toBeHidden();
  await expect(button("Add Input")).toBeHidden();
  await expect
    .poll(async () => (await boundsOf(canvas)).width)
    .toBeGreaterThan(bounds.width);
  await button("Fit graph").click();
  await button("Node library").press("Enter");
  await button("Inspector").press("Enter");
  await expect(name).toHaveValue(longName);
  await expect(prompt).toHaveValue(longPrompt);
  await canvas.click({ position: { x: 50, y: 80 } });
  await expect(page.getByText("Nothing selected")).toBeVisible();
  expect(errors).toEqual([]);
});
