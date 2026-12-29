import type { Locator, Page } from "@playwright/test";

/** The frontend as a visitor gets it, seen for its theme: which design it shows and the values that design sets. */
export class ThemedPage {
  readonly page: Page;
  /** The root element, which carries the shown design in `data-design`. */
  readonly root: Locator;
  readonly #url: string;

  constructor(page: Page, url: string) {
    this.page = page;
    this.#url = url;
    this.root = page.locator("html");
  }

  /** Loads the home page fresh and waits until it is drawn. */
  async open(): Promise<void> {
    await this.page.goto(this.#url);
    await this.page.getByRole("banner").first().waitFor({ state: "visible" });
  }

  /** The computed value of a CSS variable on the root element, such as `--color-primary-500`. */
  cssVariable(name: string): Promise<string> {
    return this.root.evaluate((root, property) => getComputedStyle(root).getPropertyValue(property).trim(), name);
  }
}
