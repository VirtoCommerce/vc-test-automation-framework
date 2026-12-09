import type { Locator } from "@playwright/test";

/**
 * Account menu opened from the avatar button of the main menu. The user's and the organization's names live in the
 * panel, so {@link open} the menu before reading them.
 */
export class AccountMenu {
  readonly button: Locator;
  readonly root: Locator;
  readonly dashboardLink: Locator;
  /** Organization name in the panel head; absent for a user without an organization. */
  readonly organizationNameLabel: Locator;

  /** @param root - Main layout: holds both the account button and the menu it opens. */
  constructor(root: Locator) {
    this.button = root.getByTestId("account-button");
    this.root = root.getByTestId("account-menu");
    this.dashboardLink = this.root.getByTestId("dashboard-link");
    this.organizationNameLabel = this.root.getByTestId("organization-name-label");
  }

  /** Clicks the account button and waits for the menu. */
  async open(): Promise<void> {
    await this.button.click();
    await this.root.waitFor();
  }

  /** Clicks the account button and waits for the menu to close. */
  async close(): Promise<void> {
    await this.button.click();
    await this.root.waitFor({ state: "hidden" });
  }
}
