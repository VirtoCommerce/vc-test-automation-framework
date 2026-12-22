import type { Locator } from "@playwright/test";

import { checkbox } from "../../ui-kit/checkbox.ts";

/** Items view of the account orders page: every product the customer bought, whatever the order. */
export class PurchasedProducts {
  readonly root: Locator;
  readonly rows: Locator;
  /** Adds the selected products to the cart; shown once a product is selected. */
  readonly addSelectedButton: Locator;

  constructor(root: Locator) {
    this.root = root;
    this.rows = root.locator(".purchased-product-row");
    this.addSelectedButton = root.getByTestId("purchased-products-add-selected-button");
  }

  productLink(sku: string): Locator {
    return this.root.getByTestId(`purchased-product-${sku}-link`);
  }

  /** Selects a product for {@link addSelectedButton}; disabled for a product that is already in the cart. */
  productCheckbox(sku: string): Locator {
    return checkbox(this.root, this.root.page().getByTestId(`purchased-product-${sku}-checkbox`));
  }

  /** Adds the last ordered quantity to the cart; gives way to a quantity stepper once the product is in the cart. */
  reorderButton(sku: string): Locator {
    return this.root.getByTestId(`purchased-product-${sku}-reorder-button`);
  }
}
