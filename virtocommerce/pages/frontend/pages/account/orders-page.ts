import type { Locator, Page } from "@playwright/test";

import { OrderReorderModal } from "../../components/orders/order-reorder-modal.ts";
import { OrderRow } from "../../components/orders/order-row.ts";
import { PurchasedProducts } from "../../components/orders/purchased-products.ts";
import { MainLayout } from "../../layouts/main-layout.ts";
import { badgeContent } from "../../ui-kit/badge.ts";

/** Account orders page: the orders view, shown first, and the items view with the purchased products. */
export class OrdersPage extends MainLayout {
  readonly path = "/account/orders";
  readonly searchInput: Locator;
  /** Orders of the current page of the list. */
  readonly rows: Locator;
  readonly reorderModal: OrderReorderModal;
  readonly itemsTab: Locator;
  readonly purchasedProducts: PurchasedProducts;
  /** Account navigation link to the orders of the whole organization; only for customers who may view them. */
  readonly organizationOrdersLink: Locator;
  /** Account navigation link to the customer's own orders; only for customers who may view the organization's. */
  readonly ownOrdersLink: Locator;
  readonly #orders: Locator;

  constructor(page: Page) {
    super(page);
    this.#orders = page.locator(".orders-page .orders");
    this.searchInput = this.#orders.locator(".orders__search-input").getByRole("textbox");
    this.rows = this.#orders.locator(".orders-list-row");
    this.reorderModal = new OrderReorderModal(page);
    this.itemsTab = page.getByTestId("orders-view-items-tab");
    this.purchasedProducts = new PurchasedProducts(page.locator(".purchased-products"));
    this.organizationOrdersLink = page.getByTestId("account-menu-organization-orders-button");
    this.ownOrdersLink = page.getByTestId("account-menu-private-orders-button");
  }

  /** @param number - Order number. */
  order(number: string): OrderRow {
    return new OrderRow(this.#orders, number);
  }

  /**
   * Chip that filters the list by a status; shown only for statuses that the found orders have. A second click clears
   * the filter.
   * @param status - Status as the platform stores it, such as `Payment required`.
   */
  statusChip(status: string): Locator {
    return this.#orders.getByTestId(`order-status-${status.toLowerCase().replaceAll(" ", "-")}-chip`);
  }

  /** Number of orders on a status chip. */
  statusCount(status: string): Locator {
    return badgeContent(this.statusChip(status));
  }

  /** Searches the orders by words, such as a product name; does not wait for the list to reload. */
  async search(words: string): Promise<void> {
    await this.searchInput.fill(words);
    await this.searchInput.press("Enter");
  }
}
