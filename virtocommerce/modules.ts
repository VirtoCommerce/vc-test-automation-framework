import type { FrontendRequirement, ModuleRequirement } from "@virtocommerce/test-automation-framework/modules";

/**
 * The platform modules that the dataset and the tests of the Virto Commerce test suite depend on. The seed manifest and
 * the tests share them, so a collection that the seed skips and the tests that use its data skip for the same reason.
 *
 * @remarks
 * A module without a `minVersion` works in any installed version. A `minVersion` is the release that brought the
 * newest feature or fix the suite uses from that module, and its comment names each feature with its version, so an
 * older platform such as the stable bundle skips only what it cannot run. Set it from the module's releases, not from
 * the version installed on a stand.
 */
export const MODULES = {
  /**
   * The AngularJS back office (Commerce Manager). Part of the platform up to 3.1092.0, and a module from 3.1093.0
   * (VCST-6338).
   */
  adminAngularJs: { id: "VirtoCommerce.AdminAngularJs" },
  backgroundJobs: { id: "VirtoCommerce.BackgroundJobs" },
  catalog: { id: "VirtoCommerce.Catalog" },
  core: { id: "VirtoCommerce.Core" },
  customer: { id: "VirtoCommerce.Customer" },
  inventory: { id: "VirtoCommerce.Inventory" },
  marketing: { id: "VirtoCommerce.Marketing" },
  notifications: { id: "VirtoCommerce.Notifications" },
  orders: { id: "VirtoCommerce.Orders" },
  /**
   * Orders as the search by product and the purchased products need it: the names and SKUs of line items in the search
   * index (VCST-7320) and the order lines summed up by product (VCST-7321), both in 3.1029.0.
   */
  ordersByProduct: { id: "VirtoCommerce.Orders", minVersion: "3.1029.0" },
  /**
   * OTP sign-in: a store's authentication types turn it on or off (3.1003.0, VCST-6169). Earlier versions keep it off
   * unless the store setting `OtpSignIn.Enabled` is on.
   */
  otp: { id: "VirtoCommerce.OTP", minVersion: "3.1003.0" },
  /** Page builder. The shell queries its page lists with `POST /api/page-builder-pages/list` (3.1039.0). */
  pageBuilder: { id: "VirtoCommerce.PageBuilderModule", minVersion: "3.1039.0" },
  payment: { id: "VirtoCommerce.Payment" },
  pickup: { id: "VirtoCommerce.XPickup" },
  pricing: { id: "VirtoCommerce.Pricing" },
  quote: { id: "VirtoCommerce.Quote" },
  shipping: { id: "VirtoCommerce.Shipping" },
  store: { id: "VirtoCommerce.Store" },
  whiteLabeling: { id: "VirtoCommerce.WhiteLabeling" },
  /**
   * Cart xAPI: shipment and payment amounts are set by the platform from the selected methods, whatever the request
   * gives (VCST-7207).
   */
  xCart: { id: "VirtoCommerce.XCart", minVersion: "3.1051.0" },
  /** Cart xAPI: `productsPricesSum`, the sum of products and quantities without a cart (3.1055.0, VCST-7322). */
  xCartPricesSum: { id: "VirtoCommerce.XCart", minVersion: "3.1055.0" },
  /** Marketing xAPI: `promotionCoupons` (3.1002.0, VCST-4590) with its `sort` applied (3.1003.0, VCST-5022). */
  xMarketing: { id: "VirtoCommerce.MarketingExperienceApi", minVersion: "3.1003.0" },
  /**
   * Order xAPI: `matchedLineItemIds` of a found order (VCST-7320), and `purchasedProducts` and
   * `organizationPurchasedProducts` (VCST-7321), both in 3.1022.0.
   */
  xOrder: { id: "VirtoCommerce.XOrder", minVersion: "3.1022.0" },
  /**
   * Profile xAPI: organization statuses, invites and member status per organization (3.1016.0, VCST-5281), company
   * roles per store (3.1018.0, VCST-5450), and organization locks per user (3.1019.0, VCST-5317).
   */
  xProfile: { id: "VirtoCommerce.ProfileExperienceApiModule", minVersion: "3.1019.0" },
} as const satisfies Readonly<Record<string, ModuleRequirement>>;

/**
 * The frontend features that tests of the Virto Commerce test suite depend on, with the vc-frontend version that
 * released each. CI deploys the released frontend while the tests target edge, so a test of a feature that is still
 * only on edge skips there instead of failing.
 */
export const FRONTEND = {
  /** The organizations menu in the header: switching, searching and locked memberships (2.63.0, #2667, VCST-6237). */
  organizationSwitcher: { feature: "organization switcher", minVersion: "2.63.0" },
  /** The preferences menu of the main menu: currency and language in one panel (2.64.0, #2701, VCST-6235). */
  preferencesMenu: { feature: "preferences menu", minVersion: "2.64.0" },
  /** The account menu in the bottom header, with the organization's name in its panel (2.64.0, #2717, VCST-6236). */
  accountMenu: { feature: "account menu in the bottom header", minVersion: "2.64.0" },
  /** Configuration sections with options as tiles and a "Required" badge (2.66.0, #2780, VCST-7308). */
  optionTiles: { feature: "configuration options as tiles", minVersion: "2.66.0" },
  /**
   * The account orders page with the search by product (#2784) and the reorder popup (#2785, both VCST-7322), the
   * purchased items view (#2789, VCST-7323) and the status chips (#2795, VCST-7362), all in 2.66.0.
   */
  ordersByProduct: {
    feature: "orders by product, reorder popup, purchased items and status chips",
    minVersion: "2.66.0",
  },
} as const satisfies Readonly<Record<string, FrontendRequirement>>;

/**
 * Why the page builder tests are skipped: the page builder module is being replaced by the site builder module. Remove
 * the skips, or the tests, once the migration settles what stays.
 */
export const PAGE_BUILDER_REPLACED = "The page builder module is being replaced by the site builder module";
