import type { FrameLocator, Locator, Page, Response } from "@playwright/test";

import { whenResponse } from "../../shared/responses.ts";
import { Blade, blades } from "../vc-shell/blade.ts";
import { ConfirmationPopup } from "../vc-shell/confirmation-popup.ts";
import { Notifications } from "../vc-shell/notifications.ts";

/** Path of the Site Builder app on the platform. */
export const SITE_BUILDER_APP_PATH = "/apps/site-builder-shell/";

/** Store and theme template the designer is opened on. */
export interface ThemeDesignerOptions {
  readonly storeId: string;
  /** Path of the request that saves the CSS of a design. */
  readonly saveCssPath: string;
}

/**
 * The "Theme" panel of the Site Builder designer: the store's designs, the colors of the open design, the preview of
 * the frontend and the theme publication. Start with {@link open}.
 */
export class ThemeDesigner {
  readonly page: Page;
  readonly themeTab: Locator;
  /** The cards of the store's designs, built-in ones included. */
  readonly gallery: Locator;
  readonly nameInput: Locator;
  readonly createButton: Locator;
  /** Toggle of the deleted designs, which can be restored until the theme is published. */
  readonly deletedToggle: Locator;
  /** Says that the open design's CSS is built from its current sources. */
  readonly designBuilt: Locator;
  readonly publishThemeButton: Locator;
  readonly notifications: Notifications;
  readonly preview: FrameLocator;
  /** The root element of the frontend page in the preview. */
  readonly previewRoot: Locator;
  readonly #options: ThemeDesignerOptions;
  readonly #colorsSummary: Locator;
  readonly #saveButton: Locator;
  readonly #popup: ConfirmationPopup;

  constructor(page: Page, options: ThemeDesignerOptions) {
    this.page = page;
    this.#options = options;
    this.themeTab = page.getByRole("tab", { name: "Theme", exact: true });
    this.gallery = page.getByRole("list", { name: "Designs", exact: true });
    this.nameInput = page.getByRole("textbox", { name: "Name", exact: true });
    this.createButton = page.getByRole("button", { name: "Create", exact: true });
    this.deletedToggle = page.getByRole("button", { name: /^Deleted \(\d+\)$/ });
    this.designBuilt = page.getByText("The design's CSS is built from its current sources.");
    const blade = new Blade(blades(page).filter({ has: this.themeTab }));
    this.publishThemeButton = blade.toolbarButton("publish-theme");
    this.#saveButton = blade.toolbarButton("save");
    this.#colorsSummary = page.locator("summary").filter({ hasText: /^\s*Colors\s*$/ });
    this.#popup = new ConfirmationPopup(page);
    this.notifications = new Notifications(page);
    this.preview = page.locator('iframe[title="Page preview"]').contentFrame();
    this.previewRoot = this.preview.locator("html");
  }

  /**
   * Loads the app fresh on a theme template of the store and opens its "Theme" panel. Opening again reloads the app, so
   * it shows what the platform has saved.
   *
   * @param theme - The store's theme, such as `default`.
   */
  async open(theme: string): Promise<void> {
    const query = new URLSearchParams({
      storeId: this.#options.storeId,
      designPath: `${theme}/templates/product.json`,
      designType: "themes",
    });
    await this.page.goto(`${SITE_BUILDER_APP_PATH}?${query}`);
    await this.themeTab.click();
    await this.gallery.waitFor({ state: "visible" });
  }

  /** The card of a design by its name in the gallery. */
  designCard(title: string): Locator {
    return this.gallery
      .getByRole("listitem")
      .filter({ has: this.page.getByRole("button", { name: title, exact: true }) });
  }

  /** Opens a design: the panel then edits it and the preview shows it. */
  async openDesign(title: string): Promise<void> {
    await this.gallery.getByRole("button", { name: title, exact: true }).click();
  }

  /** Creates a design from the built-in one that the form proposes. */
  async createDesign(title: string): Promise<void> {
    await this.nameInput.fill(title);
    await this.createButton.click();
  }

  useForStoreButton(title: string): Locator {
    return this.page.getByRole("button", { name: `Use for the store: ${title}`, exact: true });
  }

  /** The line that names the design the store shows once the theme is published. */
  storeDesign(title: string): Locator {
    return this.page.getByText(`Store's design: ${title}`, { exact: true });
  }

  /** Chooses the open design for the store. */
  async useForStore(title: string): Promise<void> {
    await this.useForStoreButton(title).click();
  }

  /** Deletes a design from its menu and confirms. */
  async deleteDesign(title: string): Promise<void> {
    await this.page.getByRole("button", { name: `More actions: ${title}`, exact: true }).click();
    await this.page.getByRole("menuitem", { name: "Delete design", exact: true }).click();
    await this.#popup.confirm();
  }

  restoreButton(title: string): Locator {
    return this.page.getByRole("button", { name: `Restore: ${title}`, exact: true });
  }

  /**
   * A color of the open design's light palette, such as `Primary 500`. Show it with {@link showColors} first.
   *
   * @param label - The color's label in the panel.
   */
  colorInput(label: string): Locator {
    return this.page.getByRole("textbox", { name: label, exact: true });
  }

  /** Expands "Colors" and a color family, such as `Primary`, unless they are expanded. */
  async showColors(family: string): Promise<void> {
    const summary = this.page.locator("summary").filter({ hasText: new RegExp(`^\\s*${family}\\s*$`) });
    if (!(await summary.isVisible())) {
      await this.#colorsSummary.click();
    }
    const expanded = await summary.locator("xpath=..").getAttribute("open");
    if (expanded === null) {
      await summary.click();
    }
  }

  /** Types a color into the open design; the preview follows before anything is saved. */
  async setColor(label: string, color: string): Promise<void> {
    await this.colorInput(label).fill(color);
    await this.colorInput(label).blur();
  }

  /** Saves the open design and waits until the platform has its new CSS. */
  async save(): Promise<void> {
    const response = await whenResponse(
      this.page,
      (candidate) => this.#isDesignCssSave(candidate),
      () => this.#saveButton.click(),
    );
    if (!response.ok()) {
      throw new Error(`The design's CSS was not saved: ${response.status()} ${await response.text()}`);
    }
  }

  #isDesignCssSave(response: Response): boolean {
    return response.request().method() === "PUT" && response.url().includes(this.#options.saveCssPath);
  }

  /** Publishes the store theme and confirms. */
  async publishTheme(): Promise<void> {
    await this.publishThemeButton.click();
    await this.#popup.confirm();
  }
}
