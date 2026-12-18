import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import {
  createNode,
  parseDocument,
  parseMetadata,
  schemaVersion,
  type BlueprintDefinition,
} from "@tetrastar/blueprints";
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
  const name = "Release review " + randomUUID();
  const revised = "Reviewed " + name;
  await page.setViewportSize({ width: 1536, height: 864 });
  await page.goto("/");
  await button("New blueprint").click();
  await title.fill(name);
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
  await expect(button("Open " + name)).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath("library.png"),
    animations: "disabled",
  });
  await button("Open " + name).click();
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
  await title.fill(revised);
  await button("Save").click();
  await expect(saved).toBeVisible();
  await button("Blueprints").click();
  await button("Delete " + revised).click();
  await expect(dialog).toContainText("Permanently delete");
  await button("Delete").click();
  await expect(dialog).toHaveText(/Saved blueprints/);
  await expect(dialog.getByText("Loading blueprints…")).toHaveCount(0);
  await expect(button("Open " + revised)).toHaveCount(0);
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
  const name = "Retry draft " + randomUUID();
  await page.setViewportSize({ width: 1024, height: 680 });
  await page.goto("/");
  await title.fill(name);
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
  const result = await page.request.get("/api/blueprints");
  expect(result.ok()).toBe(true);
  const items: unknown = await result.json();
  if (!Array.isArray(items)) throw new Error("Expected blueprint metadata.");
  const created = items.map(parseMetadata).filter((item) => item.name === name);
  expect(created).toHaveLength(1);
  await button("Open " + name).click();
  await button("Discard").click();
  await expect(title).toHaveValue(name);
  await page.getByRole("group", { name: "Codex", exact: true }).click();
  await expect(field("Prompt")).toHaveValue("Keep this");
  const [document] = created;
  if (!document) throw new Error("Missing saved draft.");
  const deletion = await page.request.delete("/api/blueprints/" + document.id, {
    data: { expectedRevision: document.revision },
  });
  expect(deletion.status()).toBe(204);
  expect(errors.sort()).toEqual([
    expect.stringMatching(/^500 http:\/\/127\.0\.0\.1:\d+\/api\/blueprints$/),
    expect.stringMatching(/^Failed to load resource: .*500/),
  ]);
});

async function seed(page: Page, name: string, definition: BlueprintDefinition) {
  const res = await page.request.post("/api/blueprints", {
    data: { name, schemaVersion, definition },
  });
  expect(res.status()).toBe(201);
  return parseDocument(await res.json());
}

async function openSaved(page: Page, name: string) {
  const { button, saved } = controls(page);
  await page.goto("/");
  await button("Blueprints").click();
  await button("Open " + name).click();
  await expect(saved).toBeVisible();
}

test("replaces a textarea selection after CRLF lines and preserves stored line endings", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const { button, group, field, saved } = controls(page);
  const name = "CRLF template " + randomUUID();
  const prefix = "first\r\nsecond\r\n";
  const document = await seed(page, name, {
    nodes: {
      codex: createNode("codex", "Codex", 1),
      output: {
        ...createNode("output", "Output", 1),
        template: prefix + "replace\r\nlast",
      },
    },
    positions: { codex: { x: 0, y: 0 }, output: { x: 320, y: 0 } },
    links: [{ id: "edge", source: "codex", target: "output" }],
    issued: { Input: 0, Codex: 1, Output: 1 },
  });
  await openSaved(page, name);
  await group("Output").click();
  const template = field("Output template");
  await template.focus();
  await template.evaluate((element) => {
    if (!(element instanceof HTMLTextAreaElement))
      throw new Error("Expected textarea");
    const start = element.value.indexOf("replace");
    element.setSelectionRange(start, start + "replace".length);
  });
  await button("Insert reference").click();
  await page.getByRole("menuitem", { name: "codex_1.output" }).click();
  await expect(template).toHaveValue("first\nsecond\n{{codex_1.output}}\nlast");
  await expect(template).toBeFocused();
  const caret = "first\nsecond\n{{codex_1.output}}".length;
  await expect
    .poll(() =>
      template.evaluate((element) =>
        element instanceof HTMLTextAreaElement
          ? [element.selectionStart, element.selectionEnd]
          : [],
      ),
    )
    .toEqual([caret, caret]);
  await button("Save").click();
  await expect(saved).toBeVisible();
  const response = await page.request.get("/api/blueprints/" + document.id);
  expect(response.ok()).toBe(true);
  expect(
    parseDocument(await response.json()).definition.nodes.output,
  ).toMatchObject({
    template: prefix + "{{codex_1.output}}\r\nlast",
  });
  expect(errors).toEqual([]);
});

test("connects restored nodes with selector characters and saves their original IDs", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const { button, group, saved } = controls(page);
  const name = "External IDs " + randomUUID();
  const target = 'b"foo';
  const document = await seed(page, name, {
    nodes: {
      codex: createNode("codex", "Codex", 1),
      [target]: createNode(target, "Output", 1),
    },
    positions: { codex: { x: 0, y: 0 }, [target]: { x: 320, y: 80 } },
    links: [],
    issued: { Input: 0, Codex: 1, Output: 1 },
  });
  await openSaved(page, name);
  await expect(page.getByText("125%", { exact: true })).toBeVisible();
  await group("Codex")
    .getByLabel("Outgoing port")
    .dragTo(group("Output").getByLabel("Incoming port"), { steps: 12 });
  expect(errors).toEqual([]);
  const edge = group("Codex to Output");
  await expect(edge).toBeVisible();
  await button("Save").click();
  await expect(saved).toBeVisible();
  const response = await page.request.get("/api/blueprints/" + document.id);
  expect(response.ok()).toBe(true);
  const { definition } = parseDocument(await response.json());
  expect(definition.nodes[target]?.referenceKey).toBe("output_1");
  expect(definition.links).toMatchObject([{ source: "codex", target }]);
  await group("Output").press("Enter");
  await expect(button("Delete node")).toBeVisible();
  await group("Output").press("Delete");
  await expect(group("Output")).toHaveCount(0);
  await expect(edge).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("reports an exhausted reference counter without changing the saved draft", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const { button, group, saved } = controls(page);
  const name = "Exhausted counter " + randomUUID();
  await seed(page, name, {
    nodes: { codex: createNode("codex", "Codex", 1) },
    positions: { codex: { x: 0, y: 0 } },
    links: [],
    issued: { Input: 0, Codex: Number.MAX_SAFE_INTEGER, Output: 0 },
  });
  await openSaved(page, name);
  await button("Add Codex").click();
  await expect(page.getByRole("alert")).toContainText("reference key limit");
  await expect(saved).toBeVisible();
  await expect(group("Codex")).toHaveCount(1);
  await button("Add Output").click();
  await expect(group("Output")).toBeVisible();
  await expect(page.getByText("output_1", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("warns about unavailable library entries and opens a healthy blueprint", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const name = "Available blueprint " + randomUUID();
  await seed(page, name, {
    nodes: {},
    positions: {},
    links: [],
    issued: { Input: 0, Codex: 0, Output: 0 },
  });
  await page.route(
    "**/api/blueprints",
    async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        headers: {
          ...response.headers(),
          "tetrastar-unavailable-blueprints": "2",
        },
      });
    },
    { times: 1 },
  );
  const { button, dialog, title } = controls(page);
  await page.goto("/");
  await button("Blueprints").click();
  await expect(dialog.getByRole("status")).toContainText(
    "2 blueprints could not be listed",
  );
  await button("Open " + name).click();
  await expect(title).toHaveValue(name);
  expect(errors).toEqual([]);
});
