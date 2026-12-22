import type { Locator, Page } from "@playwright/test";

import { checkbox } from "../../ui-kit/checkbox.ts";
import { QuantityControl } from "../../ui-kit/quantity-control.ts";
import { productItem, productItems } from "../catalog/product-items.ts";

/** Popup that adds chosen lines of a past order to the cart, opened from the order's row. */
export class OrderReorderModal {
  readonly root: Locator;
  readonly lines: Locator;
  readonly addButton: Locator;

  constructor(page: Page) {
    this.root = page.getByTestId("order-reorder-modal");
    this.lines = productItems(this.root);
    this.addButton = this.root.getByTestId("order-reorder-add-button");
  }

  /** Checkbox of a line; ticked by default for a product that can be bought. */
  lineCheckbox(sku: string): Locator {
    return checkbox(productItem(this.root, sku), this.root.page().getByRole("checkbox"));
  }

  /** Quantity of a line, a stepper whatever control the rest of the frontend uses. */
  lineQuantity(sku: string): QuantityControl {
    return new QuantityControl(productItem(this.root, sku), "stepper", "blur");
  }
}
