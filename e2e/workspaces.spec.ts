import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect } from "@playwright/test";
import { collectErrors } from "./errors.js";

test("local workspace registrations and session selection stay independent of saved graphs", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "tetrastar-projects-")),
  );
  const first = join(root, "first"),
    second = join(root, "second"),
    moved = join(root, "moved");
  const file = join(moved, "notes.txt");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const selector = page.getByRole("button", { name: /^Workspace: / });
  const menu = page.getByRole("menu", { name: "Select workspace" });
  const workspace = (name: string) =>
    menu.getByRole("menuitemradio", { name, exact: true });
  const menuAction = (name: string) =>
    menu.getByRole("menuitem", { name, exact: true });
  const manage = async () => {
    await selector.click();
    await menuAction("Manage workspaces").click();
    await expect(
      page.getByRole("dialog", { name: "Manage workspaces" }),
    ).toBeVisible();
  };
  const name = page.getByLabel("Display name");
  const path = page.locator("#workspace-path");
  let nextFolder: string | null = null;
  let pickerCalls = 0;
  await page.route("**/api/workspaces/choose-directory", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({});
    pickerCalls++;
    await route.fulfill({ json: { rootPath: nextFolder } });
  });
  const choose = async (directory: string | null, expected = directory) => {
    nextFolder = directory;
    const previousCalls = pickerCalls;
    await button("Choose folder…").press("Enter");
    await expect.poll(() => pickerCalls).toBe(previousCalls + 1);
    await expect(button("Choose folder…")).toBeEnabled();
    await expect(path).toHaveText(expected ?? "No folder selected");
    await expect(page.getByRole("dialog")).toHaveCount(1);
  };
  const title = "Workspace test " + root.split(/[/\\]/).pop();
  try {
    await Promise.all(
      [first, second, moved].map((directory) => mkdir(directory)),
    );
    await writeFile(file, "keep");
    await page.goto("/");
    await page.getByLabel("Blueprint name").fill(title);
    await button("Add Input").click();
    await selector.press("Enter");
    await menuAction("Add workspace").click();
    await name.fill("First");
    await expect(
      page.getByRole("textbox", { name: "Directory path" }),
    ).toHaveCount(0);
    await expect(button("Register")).toBeDisabled();
    await choose(null);
    await expect(button("Register")).toBeDisabled();
    await choose(first);
    await expect(name).toHaveValue("First");
    await page.setViewportSize({ width: 800, height: 640 });
    await page.screenshot({
      path: test.info().outputPath("chosen-folder.png"),
      animations: "disabled",
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    const created = page.waitForResponse(
      (response) =>
        response.status() === 201 && response.url().endsWith("/api/workspaces"),
    );
    await button("Register").click();
    const location = (await created).headers().location;
    if (!location) throw new Error("Missing registration location");
    await expect(selector).toBeFocused();
    await selector.press("Enter");
    await expect(workspace("First")).toBeEnabled();
    await workspace("First").press("Enter");
    await expect(menu).toBeHidden();
    await expect(selector).toBeFocused();
    await expect(selector).toHaveAccessibleName("Workspace: First");
    await button("Save").click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await selector.click();
    await menuAction("Add workspace").click();
    await name.fill("Second");
    await choose(first);
    await button("Register").click();
    await expect(page.getByRole("alert")).toContainText("already registered");
    await expect(name).toHaveValue("Second");
    await expect(path).toHaveText(first);
    await choose(second);
    await button("Register").click();
    await selector.click();
    await expect(workspace("First")).toHaveAttribute("aria-checked", "true");
    await workspace("Second").click();
    await expect(selector).toHaveAccessibleName("Workspace: Second");
    await expect(button("Save")).toBeDisabled();
    await expect(page.getByLabel("Blueprint name")).toHaveValue(title);
    await expect(
      page.getByRole("group", { name: "Input", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await selector.click();
    await expect(workspace("First")).toBeEnabled();
    await expect(workspace("Second")).toBeEnabled();
    await expect(workspace("Second")).toHaveAttribute("aria-checked", "true");
    await menu.screenshot({
      path: test.info().outputPath("workspace-selector.png"),
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 800, height: 640 });
    await page.screenshot({
      path: test.info().outputPath("compact.png"),
      animations: "disabled",
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await button("New blueprint").click();
    await button("Blueprints").click();
    await expect(button("Open " + title)).toContainText("Revision 1");
    await button("Open " + title).click();
    await expect(selector).toHaveAccessibleName("Workspace: Second");
    await expect(
      page.getByRole("group", { name: "Input", exact: true }),
    ).toBeVisible();
    await manage();
    await button("Edit Second").click();
    await name.fill("Moved");
    await expect(path).toHaveText(second);
    await choose(null, second);
    await expect(name).toHaveValue("Moved");
    await choose(moved);
    await button("Save changes").click();
    await expect(
      page.getByRole("dialog", { name: "Manage workspaces" }),
    ).toContainText(moved);
    await page.keyboard.press("Escape");
    await expect(selector).toHaveAccessibleName("Workspace: Moved");
    await page.screenshot({
      path: test.info().outputPath("editor.png"),
      animations: "disabled",
    });
    await manage();
    await button("Edit First").click();
    await name.fill("Local edit");
    expect(
      (
        await page.request.put(location, {
          data: { name: "Other window", expectedRevision: 1 },
        })
      ).status(),
    ).toBe(200);
    await button("Save changes").click();
    await expect(page.getByRole("alert")).toContainText("Revision conflict");
    await expect(name).toHaveValue("Local edit");
    await button("Cancel").click();
    await rmdir(first);
    await button("Refresh").click();
    await expect(page.getByRole("dialog")).toContainText("does not exist");
    await expect(button("Edit Other window")).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(selector).toBeFocused();
    await selector.press("Enter");
    await expect(workspace("Other window")).toContainText("does not exist");
    await expect(workspace("Other window")).toBeDisabled();
    await expect(workspace("Moved")).toHaveAttribute("aria-checked", "true");
    await expect(workspace("Moved")).toContainText(moved);
    await menu.screenshot({
      path: test.info().outputPath("workspace-menu.png"),
      animations: "disabled",
    });
    await page.setViewportSize({ width: 800, height: 640 });
    await page.screenshot({
      path: test.info().outputPath("workspace-menu-compact.png"),
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    await expect(selector).toBeFocused();
    await manage();
    await button("Clear selection").click();
    await expect(selector).toHaveAccessibleName("Workspace: No workspace");
    await selector.click();
    await workspace("Moved").click();
    await page.reload();
    await expect(selector).toHaveAccessibleName("Workspace: No workspace");
    await selector.click();
    await workspace("Moved").click();
    await manage();
    await button("Delete Moved").click();
    await expect(page.getByRole("dialog")).toContainText(
      "Project files will not be deleted",
    );
    await button("Delete").click();
    await expect(page.getByRole("dialog")).toContainText("does not exist");
    await expect(button("Edit Moved")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(selector).toHaveAccessibleName("Workspace: No workspace");
    expect(await readFile(file, "utf8")).toBe("keep");
    expect(errors.sort()).toEqual([
      expect.stringMatching(/^409 http:\/\/127\.0\.0\.1:\d+\/api\/workspaces$/),
      expect.stringMatching(
        /^409 http:\/\/127\.0\.0\.1:\d+\/api\/workspaces\/[a-f0-9-]+$/,
      ),
      ...[409, 409].map((code) =>
        expect.stringMatching(
          new RegExp("^Failed to load resource: .*" + code),
        ),
      ),
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
