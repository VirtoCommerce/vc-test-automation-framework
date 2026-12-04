import type { Locator } from "@playwright/test";

import { attributeSelector } from "../../../shared/selectors.ts";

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
