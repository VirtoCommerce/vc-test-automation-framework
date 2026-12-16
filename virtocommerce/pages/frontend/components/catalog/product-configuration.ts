import type { Locator } from "@playwright/test";

import { exactText } from "../../../shared/selectors.ts";
import { ProductConfigurationSection } from "./product-configuration-section.ts";

/** Configuration area of a configurable product page. */
export class ProductConfiguration {
  readonly root: Locator;

  constructor(root: Locator) {
    this.root = root;
  }

  /** @param name - Section title, such as `Memory`, matched exactly. */
  section(name: string): ProductConfigurationSection {
    return new ProductConfigurationSection(
      this.root.getByTestId("section").filter({
        has: this.root
          .page()
          .getByTestId("section-title")
          .filter({ hasText: exactText(name) }),
      }),
    );
  }
}
