import type { Locator } from "@playwright/test";

import { ProductConfigurationOption } from "./product-configuration-option.ts";

/** Product configuration section, such as Memory, with its options as tiles. */
export class ProductConfigurationSection {
  readonly root: Locator;
  /** The checked option tile; its accessible name is the option's product name. */
  readonly selectedOption: Locator;
  /** The "Required" badge; only a required section has it. */
  readonly requiredMark: Locator;
  readonly #options: Locator;

  constructor(root: Locator) {
    this.root = root;
    this.requiredMark = root.getByTestId("section-required-badge");
    this.#options = root.getByTestId("product-option");
    this.selectedOption = this.#options.and(root.getByRole("radio", { checked: true }));
  }

  /** @param name - Option's product name, matched exactly. */
  option(name: string): ProductConfigurationOption {
    return new ProductConfigurationOption(this.#options.and(this.root.getByRole("radio", { name, exact: true })));
  }

  /**
   * Selects the option; does not wait for the price to update.
   * @param name - Option's product name, matched exactly.
   */
  async select(name: string): Promise<ProductConfigurationOption> {
    const option = this.option(name);
    await option.select();
    return option;
  }
}
