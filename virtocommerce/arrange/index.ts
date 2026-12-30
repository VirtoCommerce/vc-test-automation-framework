import type { CartsArrange } from "./carts.ts";
import type { CatalogArrange } from "./catalog.ts";
import type { ContentArrange } from "./content.ts";
import type { ArrangeContext } from "./context.ts";
import type { CustomersArrange } from "./customers.ts";
import type { Mailbox } from "./mailbox.ts";
import type { MarketingArrange } from "./marketing.ts";
import type { OrdersArrange } from "./orders.ts";
import type { PickupArrange } from "./pickup.ts";
import type { PlatformArrange } from "./platform.ts";
import type { PricingArrange } from "./pricing.ts";
import type { SecurityArrange } from "./security.ts";
import type { ThemeDesignsArrange } from "./theme-designs.ts";

import { cartsArrange } from "./carts.ts";
import { catalogArrange } from "./catalog.ts";
import { contentArrange } from "./content.ts";
import { customersArrange } from "./customers.ts";
import { mailboxArrange } from "./mailbox.ts";
import { marketingArrange } from "./marketing.ts";
import { ordersArrange } from "./orders.ts";
import { pickupArrange } from "./pickup.ts";
import { platformArrange } from "./platform.ts";
import { pricingArrange } from "./pricing.ts";
import { securityArrange } from "./security.ts";
import { themeDesignsArrange } from "./theme-designs.ts";

export type { ArrangedCart, ArrangedShoppingList, CartItem, CartsArrange } from "./carts.ts";
export type { ArrangedCatalog, ArrangedCategory, ArrangedProduct, CatalogArrange } from "./catalog.ts";
export type { ArrangedAsset, ArrangedContentFile, ArrangedPage, ContentArrange } from "./content.ts";
export type { ArrangeContext } from "./context.ts";
export type { ArrangedMember, Customer, CustomerOptions, CustomersArrange, SavedAddress } from "./customers.ts";
export type { Email, Mailbox, MailQuery } from "./mailbox.ts";
export type { MarketingArrange } from "./marketing.ts";
export type { ArrangedQuote, OrderLine, OrdersArrange } from "./orders.ts";
export type { ArrangedPickupLocation, ArrangedPickupLocations, PickupArrange } from "./pickup.ts";
export type { ArrangedDynamicProperty, PlatformArrange } from "./platform.ts";
export type { PricingArrange } from "./pricing.ts";
export type {
  ArrangedApiKey,
  ArrangedOAuthApp,
  ArrangedRole,
  PlatformAccount,
  PlatformUser,
  SecurityArrange,
} from "./security.ts";
export type { Shopper, StoreContext } from "./shopper.ts";
export type { ArrangedDesign, BuiltDesign, DesignStore, ThemeDesignsArrange } from "./theme-designs.ts";

export { customerOf } from "./customers.ts";
export { shopperOf, signedInShopper } from "./shopper.ts";

/**
 * Creates test data and removes it after the test, last first, so tests have no teardown code. Data is created as
 * the store administrator, except carts, shopping lists, quotes and member addresses, which are created in a
 * shopper's session. `…Later` methods create nothing: they only remove data that the code under test creates. The
 * methods are grouped by domain:
 *
 * - `customers`: members, organizations, memberships, frontend customers and their addresses.
 * - `carts`: carts and shopping lists in a shopper's session.
 * - `orders`: orders and quotes.
 * - `catalog`: catalogs, categories, products, personalization tags and completeness channels.
 * - `pickup`: pickup locations, and waiting until xAPI offers them.
 * - `content`: assets, content files, menu link lists and page builder pages.
 * - `platform`: stores, dictionaries, dynamic properties and white-labeling settings.
 * - `mailbox`: the e-mails that the platform sends; it creates nothing.
 * - `security`: platform users, roles, API keys and OAuth apps.
 * - `pricing`: pricelists, prices and pricelist assignments.
 * - `marketing`: promotions and dynamic content.
 * - `themeDesigns`: stores with designs of their own in Site Builder.
 */
export interface Arrange {
  readonly customers: CustomersArrange;
  readonly carts: CartsArrange;
  readonly orders: OrdersArrange;
  readonly catalog: CatalogArrange;
  readonly pickup: PickupArrange;
  readonly content: ContentArrange;
  readonly platform: PlatformArrange;
  readonly mailbox: Mailbox;
  readonly security: SecurityArrange;
  readonly pricing: PricingArrange;
  readonly marketing: MarketingArrange;
  readonly themeDesigns: ThemeDesignsArrange;
}

/**
 * Returns the `arrange` of one test. What it creates is removed by the `later` actions of the context.
 *
 * @param context - The sign-in, sign-out, store and removal list that the domains use.
 * @returns The `arrange`.
 */
export function createArrange(context: ArrangeContext): Arrange {
  const carts = cartsArrange(context);
  const platform = platformArrange(context);

  return {
    customers: customersArrange(context, carts),
    carts,
    orders: ordersArrange(context),
    catalog: catalogArrange(context),
    pickup: pickupArrange(context),
    content: contentArrange(context),
    platform,
    mailbox: mailboxArrange(context),
    security: securityArrange(context),
    pricing: pricingArrange(context),
    marketing: marketingArrange(context),
    themeDesigns: themeDesignsArrange(context, platform),
  };
}
