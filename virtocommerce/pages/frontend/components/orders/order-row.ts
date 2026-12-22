import type { Locator } from "@playwright/test";

/** Order in the list of the account orders page, as a table row on desktop. */
export class OrderRow {
  readonly root: Locator;
  /** Short list of the ordered products; with a product search, only the products that match it. */
  readonly itemsLabel: Locator;
  /** Opens the reorder popup, `OrderReorderModal`. */
  readonly reorderButton: Locator;
  /** Product names of the expanded lines, in the shown order; call {@link expandLines} first. */
  readonly lineNames: Locator;
  readonly #linesToggle: Locator;

  /**
   * @param list - Orders list holding the row.
   * @param number - Order number.
   */
  constructor(list: Locator, number: string) {
    this.root = list.locator(".orders-list-row").filter({ has: list.page().getByTestId(`order-${number}-link`) });
    this.itemsLabel = this.root.locator(".orders-list-row__items");
    this.reorderButton = this.root.getByTestId(`order-${number}-reorder-button`);
    this.#linesToggle = this.root.getByTestId(`order-${number}-items-icon-button`);
    this.lineNames = this.root.locator("+ .orders-list-row__lines-row").locator(".order-lines-preview__name");
  }

  /** Shows the lines of the order under the row; the lines must be collapsed. Does not wait for them. */
  async expandLines(): Promise<void> {
    await this.#linesToggle.click();
  }
}
