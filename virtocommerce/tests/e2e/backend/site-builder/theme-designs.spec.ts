import { ADMINISTRATOR } from "@dataset/users.ts";
import { expect, test } from "@fixtures";
import { PLATFORM_FEATURES } from "@modules";
import { uniqueId } from "@virtocommerce/test-automation-framework/core";

const COLOR = "Primary 500";
const COLOR_FAMILY = "Primary";
const COLOR_VARIABLE = "--color-primary-500";
const NEW_COLOR = "#b4005a";

test.describe("theme designs (platform admin)", () => {
  test.use({ user: ADMINISTRATOR, platformFeatures: { themeDesigns: PLATFORM_FEATURES.themeDesigns } });

  test("a created design stays in the gallery", async ({ arrange, themeDesigner }) => {
    const title = uniqueId("e2e-design");
    const theme = await test.step("arrange: keep the store theme as it is", async () => {
      await arrange.themeDesigns.restoreStoreLater();
      return arrange.themeDesigns.storeTheme();
    });
    await test.step("arrange: open the theme panel", () => themeDesigner.open(theme));

    await test.step("act: create a design", () => themeDesigner.createDesign(title));

    await test.step("assert: the gallery shows it, not yet chosen for the store", async () => {
      await expect(themeDesigner.designCard(title)).toBeVisible();
      await expect(themeDesigner.useForStoreButton(title)).toBeVisible();
    });
    await test.step("assert: the gallery still shows it after a reload", async () => {
      await themeDesigner.open(theme);
      await expect(themeDesigner.designCard(title)).toBeVisible();
    });
  });

  test("an edited color shows in the preview and not on the frontend before publishing", async ({
    arrange,
    themeDesigner,
    themedPage,
  }) => {
    const { design, theme } = await test.step("arrange: a design", async () => ({
      design: await arrange.themeDesigns.storeDesign(),
      theme: await arrange.themeDesigns.storeTheme(),
    }));
    const published = await test.step("arrange: the frontend's color", async () => {
      await themedPage.open();
      return themedPage.cssVariable(COLOR_VARIABLE);
    });
    await test.step("arrange: open the design", async () => {
      await themeDesigner.open(theme);
      await themeDesigner.openDesign(design.title);
      await expect(themeDesigner.previewRoot).toHaveAttribute("data-design", design.theme);
    });

    await test.step("act: choose it for the store, change a color and save", async () => {
      await themeDesigner.useForStore(design.title);
      await expect(themeDesigner.storeDesign(design.title)).toBeVisible();
      await themeDesigner.showColors(COLOR_FAMILY);
      await themeDesigner.setColor(COLOR, NEW_COLOR);
      await themeDesigner.save();
    });

    await test.step("assert: the preview shows the new color", async () => {
      await expect(themeDesigner.previewRoot).toHaveCSS(COLOR_VARIABLE, NEW_COLOR);
    });
    await test.step("assert: the frontend shows what it showed before", async () => {
      await themedPage.open();
      await expect(themedPage.root).not.toHaveAttribute("data-design", design.theme);
      expect(await themedPage.cssVariable(COLOR_VARIABLE)).toBe(published);
    });
  });

  test("the frontend shows the design chosen for the store once the theme is published", async ({
    arrange,
    themeDesigner,
    themedPage,
  }) => {
    const { design, theme } = await test.step("arrange: a design", async () => ({
      design: await arrange.themeDesigns.storeDesign(),
      theme: await arrange.themeDesigns.storeTheme(),
    }));
    await test.step("arrange: open the design", async () => {
      await themeDesigner.open(theme);
      await themeDesigner.openDesign(design.title);
      await expect(themeDesigner.previewRoot).toHaveAttribute("data-design", design.theme);
    });

    await test.step("act: change a color, choose the design for the store and publish", async () => {
      await themeDesigner.showColors(COLOR_FAMILY);
      await themeDesigner.setColor(COLOR, NEW_COLOR);
      await themeDesigner.save();
      await expect(themeDesigner.designBuilt).toBeVisible();
      await themeDesigner.useForStore(design.title);
      await expect(themeDesigner.storeDesign(design.title)).toBeVisible();
      await themeDesigner.publishTheme();
    });

    await test.step("assert: the publication is reported", async () => {
      await expect(themeDesigner.notifications.success).toContainText("Theme published");
    });
    await test.step("assert: the frontend shows the design and its color", async () => {
      await themedPage.open();
      await expect(themedPage.root).toHaveAttribute("data-design", design.theme);
      await expect(themedPage.root).toHaveCSS(COLOR_VARIABLE, NEW_COLOR);
    });
  });

  test("a deleted design leaves the gallery and can be restored", async ({ arrange, themeDesigner }) => {
    const { design, theme } = await test.step("arrange: a design", async () => ({
      design: await arrange.themeDesigns.storeDesign(),
      theme: await arrange.themeDesigns.storeTheme(),
    }));
    await test.step("arrange: open the theme panel", () => themeDesigner.open(theme));

    await test.step("act: delete the design", () => themeDesigner.deleteDesign(design.title));
    await test.step("assert: the gallery no longer shows it, also after a reload", async () => {
      await expect(themeDesigner.designCard(design.title)).toHaveCount(0);
      await themeDesigner.open(theme);
      await expect(themeDesigner.designCard(design.title)).toHaveCount(0);
    });

    await test.step("act: restore it from the deleted designs", async () => {
      await themeDesigner.deletedToggle.click();
      await themeDesigner.restoreButton(design.title).click();
    });
    await test.step("assert: the gallery shows it again", async () => {
      await expect(themeDesigner.designCard(design.title)).toBeVisible();
    });
  });

  test("a color changed in one design does not change another", async ({ arrange, themeDesigner }) => {
    const { edited, other, theme } = await test.step("arrange: two designs", async () => ({
      edited: await arrange.themeDesigns.storeDesign(),
      other: await arrange.themeDesigns.storeDesign(),
      theme: await arrange.themeDesigns.storeTheme(),
    }));
    const original = await test.step("arrange: the second design's color", async () => {
      await themeDesigner.open(theme);
      await themeDesigner.openDesign(other.title);
      await expect(themeDesigner.previewRoot).toHaveAttribute("data-design", other.theme);
      await themeDesigner.showColors(COLOR_FAMILY);
      return themeDesigner.colorInput(COLOR).inputValue();
    });

    await test.step("act: change the color of the first design and save", async () => {
      await themeDesigner.openDesign(edited.title);
      await expect(themeDesigner.previewRoot).toHaveAttribute("data-design", edited.theme);
      await themeDesigner.showColors(COLOR_FAMILY);
      await themeDesigner.setColor(COLOR, NEW_COLOR);
      await themeDesigner.save();
    });

    await test.step("assert: the first design keeps the new color and the second its own", async () => {
      await themeDesigner.open(theme);
      await themeDesigner.openDesign(other.title);
      await expect(themeDesigner.previewRoot).toHaveAttribute("data-design", other.theme);
      await expect(themeDesigner.previewRoot).not.toHaveCSS(COLOR_VARIABLE, NEW_COLOR);
      await themeDesigner.showColors(COLOR_FAMILY);
      await expect(themeDesigner.colorInput(COLOR)).toHaveValue(original);

      await themeDesigner.openDesign(edited.title);
      await themeDesigner.showColors(COLOR_FAMILY);
      await expect(themeDesigner.colorInput(COLOR)).toHaveValue(NEW_COLOR);
    });
  });
});
