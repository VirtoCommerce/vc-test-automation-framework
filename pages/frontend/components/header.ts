import type { Locator } from "@playwright/test";

import { attributeSelector } from "../../selectors";

/** Ship-to address attributes to match exactly; omitted fields match any address. */
export interface ShipToAddressFilter {
  readonly postalCode?: string;
  readonly countryName?: string;
  readonly regionName?: string;
  readonly city?: string;
  readonly line1?: string;
}

/** Ship-to address selector of the top header. */
export class ShipToSelector {
  readonly root: Locator;
  readonly selectedAddressLabel: Locator;
  readonly addressesList: Locator;

  constructor(root: Locator) {
    this.root = root;
    this.selectedAddressLabel = root.getByTestId("selected-address-label");
    this.addressesList = root.getByTestId("shipping-addresses-list");
  }

  /** Address buttons in the opened list whose data attributes match the filter. */
  address(filter: ShipToAddressFilter): Locator {
    return this.addressesList.locator(
      `button${attributeSelector({
        "data-postal-code": filter.postalCode,
        "data-country": filter.countryName,
        "data-region": filter.regionName,
        "data-city": filter.city,
        "data-line-1": filter.line1,
      })}`,
    );
  }
}

/** Account menu opened from the account button. */
export class AccountMenu {
  readonly root: Locator;
  readonly dashboardLink: Locator;

  constructor(root: Locator) {
    this.root = root;
    this.dashboardLink = root.getByTestId("dashboard-link");
  }
}

/** Organizations menu opened from the main menu's organizations button, shown to members of several organizations. */
export class OrganizationsMenu {
  readonly button: Locator;
  readonly root: Locator;
  readonly organizationsEmptyList: Locator;
  readonly organizationOptions: Locator;
  readonly #searchInput: Locator;
  readonly #searchButton: Locator;

  /** @param root - Main layout: holds both the organizations button and the menu it opens. */
  constructor(root: Locator) {
    this.button = root.getByTestId("organizations-button");
    this.root = root.locator("[role='dialog']").filter({ has: root.page().getByTestId("organizations-list") });
    this.organizationsEmptyList = this.root.getByTestId("organizations-empty-list");
    this.organizationOptions = this.root.locator("[data-vc-organization-option] [role='option']");
    this.#searchInput = this.root.getByTestId("organizations-search").locator("input");
    this.#searchButton = this.root.getByTestId("organizations-search-button");
  }

  /** Clicks the organizations button and waits for the menu. */
  async open(): Promise<void> {
    await this.button.click();
    await this.root.waitFor();
  }

  /** Organization entry matched by its exact `data-organization-name`. */
  organization(name: string): Locator {
    return this.root.locator(attributeSelector({ "data-organization-name": name }));
  }

  /** Clickable option that switches to the organization; disabled for a locked membership. */
  organizationOption(name: string): Locator {
    return this.root.locator(`[role='option']:has(${attributeSelector({ "data-organization-name": name })})`);
  }

  /** Types a term into the organization search and clicks search; does not wait for the results. */
  async searchOrganizations(term: string): Promise<void> {
    await this.#searchInput.fill(term);
    await this.#searchButton.click();
  }
}

/** Preferences menu opened from the main menu's preferences button: currency and language of the store. */
export class PreferencesMenu {
  readonly button: Locator;
  /** Text of the preferences button: the current currency and language, such as `USD · EN`. */
  readonly value: Locator;
  readonly root: Locator;
  readonly #currencies: Locator;
  readonly #languages: Locator;

  /** @param root - Main layout: holds both the preferences button and the menu it opens. */
  constructor(root: Locator) {
    this.button = root.getByTestId("preferences-menu-button");
    this.value = this.button.getByTestId("preferences-menu-value");
    this.root = root.getByTestId("preferences-menu-panel");
    this.#currencies = this.root.getByTestId("preferences-menu-currencies");
    this.#languages = this.root.getByTestId("preferences-menu-languages");
  }

  /** Clicks the preferences button and waits for the menu. */
  async open(): Promise<void> {
    await this.button.click();
    await this.root.waitFor();
  }

  /**
   * Opens the menu, picks a currency and waits for the menu to close; does not wait for the page to reload.
   * @param code - Currency code, such as `EUR`.
   */
  async selectCurrency(code: string): Promise<void> {
    await this.#pick(this.#currencies.locator(attributeSelector({ "data-currency-code": code })));
  }

  /**
   * Opens the menu, picks a language and waits for the menu to close; does not wait for the page to reload.
   * @param cultureName - Culture name, such as `de-DE`.
   */
  async selectLanguage(cultureName: string): Promise<void> {
    await this.#pick(this.#languages.locator(attributeSelector({ "data-culture-name": cultureName })));
  }

  async #pick(option: Locator): Promise<void> {
    await this.open();
    await option.click();
    await this.root.waitFor({ state: "hidden" });
  }
}

/** Top header: ship-to address and account menu. */
export class TopHeader {
  readonly root: Locator;
  readonly accountButton: Locator;
  readonly organizationNameLabel: Locator;
  readonly accountMenu: AccountMenu;
  readonly addShippingAddressButton: Locator;
  readonly shipToSelector: ShipToSelector;

  constructor(root: Locator) {
    this.root = root;
    this.accountButton = root.getByTestId("account-button");
    this.organizationNameLabel = this.accountButton.getByTestId("organization-name-label");
    this.accountMenu = new AccountMenu(root.getByTestId("account-menu"));
    this.addShippingAddressButton = root.getByTestId("add-shipping-address-button");
    this.shipToSelector = new ShipToSelector(root.getByTestId("ship-to-selector"));
  }

  /** Clicks the account button and waits for the account menu. */
  async openAccountMenu(): Promise<void> {
    await this.accountButton.click();
    await this.accountMenu.root.waitFor();
  }
}
