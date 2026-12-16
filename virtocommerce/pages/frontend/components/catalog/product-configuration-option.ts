import type { Locator } from "@playwright/test";

/** Option tile of a product configuration section; the tile is a radio, so read its state with `toBeChecked`. */
export class ProductConfigurationOption {
  readonly root: Locator;

  constructor(root: Locator) {
    this.root = root;
  }

  /** Clicks the tile; does not wait for the price to update. */
  async select(): Promise<void> {
    await this.root.click();
  }
}
