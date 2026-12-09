import type { Locator, Page } from "@playwright/test";

import { AccountMenu } from "../components/header/account-menu.ts";
import { OrganizationsMenu } from "../components/header/organizations-menu.ts";
import { PreferencesMenu } from "../components/header/preferences-menu.ts";
import { TopHeader } from "../components/header/top-header.ts";
import { badgeContent } from "../ui-kit/badge.ts";

/**
 * Base of frontend pages in the main layout (`MainLayout`): top header and cart badge; open the page with
 * {@link navigate}. The multi-step checkout steps use the frontend's secure layout instead and are driven by
 * `CheckoutFlow`.
 */
export abstract class MainLayout {
  readonly page: Page;
  /** Main layout; scope for the page's own content. */
  readonly root: Locator;
  readonly topHeader: TopHeader;
  readonly organizationsMenu: OrganizationsMenu;
  readonly preferencesMenu: PreferencesMenu;
  readonly accountMenu: AccountMenu;
  /** Cart badge in the desktop main menu: the number of items in the cart. */
  readonly cartQuantityLabel: Locator;
  /** Path relative to the frontend base URL. */
  abstract readonly path: string;

  constructor(page: Page) {
    this.page = page;
    this.root = page.locator(".main-layout");
    this.topHeader = new TopHeader(page.getByTestId("top-header"));
    this.organizationsMenu = new OrganizationsMenu(this.root);
    this.preferencesMenu = new PreferencesMenu(this.root);
    this.accountMenu = new AccountMenu(this.root);
    this.cartQuantityLabel = badgeContent(page.getByTestId("desktop-main-menu-cart-link"));
  }

  /** Goes to {@link path} and waits for the `load` event only; wait for page content with assertions. */
  async navigate(): Promise<void> {
    await this.page.goto(this.path, { waitUntil: "load" });
  }
}
