import type { Locator } from "@playwright/test";

import { ShipToSelector } from "./ship-to-selector.ts";

/** Top header: ship-to address. */
export class TopHeader {
  readonly root: Locator;
  readonly addShippingAddressButton: Locator;
  readonly shipToSelector: ShipToSelector;

  constructor(root: Locator) {
    this.root = root;
    this.addShippingAddressButton = root.getByTestId("add-shipping-address-button");
    this.shipToSelector = new ShipToSelector(root.getByTestId("ship-to-selector"));
  }
}
