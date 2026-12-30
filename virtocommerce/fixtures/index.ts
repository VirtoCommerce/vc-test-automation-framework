import type { BrowserContext } from "@playwright/test";
import type { Credentials } from "@virtocommerce/test-automation-framework/auth";
import type { DefaultFixtures, DefaultWorkerFixtures } from "@virtocommerce/test-automation-framework/fixtures";
import type { Arrange, Shopper } from "../arrange/index.ts";
import type { SuiteEnv } from "../env.ts";
import type { PlatformFeatureRequirement } from "../modules.ts";
import type { StoreUnderTest } from "../support/store-under-test.ts";

import { randomUUID } from "node:crypto";

import { PageBuilderShell } from "@pages/backend/page-builder/page-builder-shell.ts";
import { PageDesigner } from "@pages/backend/page-designer/page-designer.ts";
import { ThemeDesigner } from "@pages/backend/site-builder/theme-designer.ts";
import { Frontend } from "@pages/frontend/frontend.ts";
import { ThemedPage } from "@pages/shared/themed-page.ts";
import { test as base } from "@playwright/test";
import { anonymousVisitorState } from "@virtocommerce/test-automation-framework/auth";
import { createUndoList, defaultFixtures } from "@virtocommerce/test-automation-framework/fixtures";

import { createArrange, shopperOf, signedInShopper } from "../arrange/index.ts";
import { THEME_PATHS } from "../builders/theme-design.ts";
import { dataset } from "../dataset/index.ts";
import { ADMINISTRATOR, STORE_ADMINISTRATOR } from "../dataset/users.ts";
import { env } from "../env.ts";
import { findStoreUnderTest } from "../support/store-under-test.ts";

export type { Arrange, CartItem, Customer, Shopper, StoreContext } from "../arrange/index.ts";

const NOT_FOUND = 404;

/** The app that a browser test opens, signed in. */
export type App = "frontend" | "backend";

/**
 * Who the frontend browser is: an anonymous visitor, a customer created for the test, or a dataset user, such as an
 * organization maintainer.
 */
export type ShopperAs = "anonymous" | "customer" | Credentials;

/** The fixtures of the test suite that one worker shares between its tests. */
export interface SuiteWorkerFixtures {
  /** The Virto Commerce dataset, as seeded. */
  readonly dataset: typeof dataset;
  /**
   * The store that the frontend (`FRONTEND_BASE_URL`) serves, as the platform has it, with its catalog, default language
   * and default currency. Tests fail when no store serves the frontend.
   */
  readonly store: StoreUnderTest;
}

/** The fixtures of the test suite for one test. */
export interface SuiteFixtures {
  /** The app that the browser starts signed in to, set by the project. `undefined` for API projects. */
  readonly app: App | undefined;
  /**
   * Who `shopper` is, set with `test.use`: `"anonymous"`, the default, `"customer"` for a customer created for the
   * test, or the credentials of a dataset user.
   */
  readonly shopperAs: ShopperAs;
  /** Creates test data and removes it after the test. */
  readonly arrange: Arrange;
  /**
   * The frontend user that the browser is, on the API: an anonymous visitor, a customer that `arrange` created, or a
   * dataset user. The default cart of a signed-in shopper is removed after the test; an anonymous visitor's after a
   * frontend test.
   */
  readonly shopper: Shopper;
  /** The frontend page objects on the test's page, built for the frontend's settings. */
  readonly frontend: Frontend;
  /** The page builder app of the admin UI on the test's page, for the store under test. */
  readonly pageBuilder: PageBuilderShell;
  /**
   * The page designer of the admin UI on the test's page, for the store under test. The browser may read and write
   * the clipboard, which the designer uses to copy and paste sections.
   */
  readonly pageDesigner: PageDesigner;
  /** The theme panel of the Site Builder designer on the test's page, for the store under test. */
  readonly themeDesigner: ThemeDesigner;
  /** The frontend in a tab of its own, for what a visitor sees of the store theme while the test stays in admin UI. */
  readonly themedPage: ThemedPage;
  /**
   * The platform features that the tests need, set with `test.use`, such as `{ themeDesigns }`. The keys are labels; a
   * test whose platform does not route a feature's path is skipped, with the reason.
   */
  readonly platformFeatures: Readonly<Record<string, PlatformFeatureRequirement>>;
  /**
   * Skips a test whose platform does not have the features that it needs. It runs for every test, but asks the platform
   * only when the test names requirements; tests do not use it.
   */
  readonly checkPlatformFeatures: undefined;
}

/**
 * Answers the storefront's web font stylesheets with an empty one. The storefront does not start until they load, so
 * a slow font service makes the designer's preview outlast the test.
 */
async function stubWebFonts(context: BrowserContext): Promise<void> {
  await context.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ contentType: "text/css", body: "" }),
  );
}

/**
 * The Playwright `test` of the Virto Commerce test suite, with the default fixtures of the framework and the fixtures
 * of the suite.
 *
 * @remarks
 * - `test.use` sets who acts: `modules`, `user` and `shopperAs`. Tests arrange their data in `arrange:` steps with
 *   `arrange`, which removes it after the test.
 * - On the frontend, the browser starts as `shopper`. In the admin UI, it starts as `user`, or as `ADMINISTRATOR`
 *   when `user` is anonymous.
 * - The browser sign-in is applied to `context`, not through the `storageState` option. Playwright sets fixtures that
 *   `storageState` depends on up before the trace starts, so their requests would be missing from the trace.
 *
 * @example
 * import { expect, test } from "@fixtures";
 *
 * const PHONE = "product-smartphone-samsung-galaxy-a57-5g";
 *
 * test.use({ shopperAs: "customer" });
 *
 * test("the cart shows the line item", async ({ arrange, shopper, frontend }) => {
 *   await test.step("arrange: a cart", () => arrange.carts.checkoutReadyCart(shopper, [{ productId: PHONE, quantity: 2 }]));
 *   const cart = frontend.cart();
 *   await cart.navigate();
 *   await expect(cart.lineItems).toHaveCount(1);
 * });
 */
export const test = base
  .extend<DefaultFixtures, DefaultWorkerFixtures<SuiteEnv>>(defaultFixtures(env))
  .extend<SuiteFixtures, SuiteWorkerFixtures>({
    dataset: [async ({}, use) => use(dataset), { scope: "worker", box: true }],

    store: [
      async ({ env, workerAdmin }, use) => use(await findStoreUnderTest(workerAdmin, env.FRONTEND_BASE_URL)),
      { scope: "worker", title: "read the store under test" },
    ],

    app: [undefined, { option: true }],

    shopperAs: ["anonymous", { option: true }],

    arrange: async ({ signIn, store, tokens, frontendSessions, platformSessions }, use) => {
      let admin: ReturnType<typeof signIn> | undefined;
      const undo = createUndoList();
      const arrange = createArrange({
        admin: () => {
          admin ??= signIn(STORE_ADMINISTRATOR);
          return admin;
        },
        signIn,
        signOut: async (credentials) => {
          await tokens.signOut(credentials);
          await frontendSessions.signOut(credentials);
          await platformSessions.signOut(credentials);
        },
        store,
        later: undo.later,
      });
      await use(arrange);
      await undo.cleanUp();
    },

    shopper: async ({ shopperAs, app, arrange, http, signIn, store }, use) => {
      if (shopperAs === "customer") {
        await use(await arrange.customers.customer());
        return;
      }
      if (shopperAs !== "anonymous") {
        const datasetUser = await signedInShopper(signIn, store, shopperAs);
        arrange.carts.removeDefaultCartLater(datasetUser);
        await use(datasetUser);
        return;
      }
      const visitor = shopperOf(http, store, randomUUID());
      if (app === "frontend") {
        arrange.carts.removeDefaultCartLater(visitor);
      }
      await use(visitor);
    },

    context: async ({ context, app, env, user, shopper, frontendSessions, platformSessions }, use) => {
      if (app === "frontend") {
        await context.setStorageState(
          shopper.credentials === undefined
            ? anonymousVisitorState(env.FRONTEND_BASE_URL, shopper.userId)
            : await frontendSessions.signedIn(env.FRONTEND_BASE_URL, shopper.credentials),
        );
      }
      if (app === "backend") {
        await context.setStorageState(await platformSessions.signedIn(env.BACKEND_BASE_URL, user ?? ADMINISTRATOR));
      }
      await use(context);
    },

    frontend: async ({ page, env }, use) => {
      await use(
        new Frontend(page, {
          quantityControl: env.QUANTITY_CONTROL,
          rangeFilterType: env.RANGE_FILTER_TYPE,
          checkoutMode: env.CHECKOUT_MODE,
        }),
      );
    },

    pageBuilder: async ({ page, env, store }, use) => {
      await use(new PageBuilderShell(page, { path: env.PAGE_BUILDER_PATH, storeId: store.id }));
    },

    pageDesigner: async ({ page, context, env, store }, use) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: env.BACKEND_BASE_URL });
      await use(new PageDesigner(page, { storeId: store.id }));
    },

    themeDesigner: async ({ context, page, store }, use) => {
      await stubWebFonts(context);
      await use(new ThemeDesigner(page, { storeId: store.id, saveCssPath: THEME_PATHS.builtCss }));
    },

    themedPage: async ({ context, env }, use) => {
      const tab = await context.newPage();
      await use(new ThemedPage(tab, env.FRONTEND_BASE_URL));
      await tab.close();
    },

    platformFeatures: [{}, { option: true }],

    checkPlatformFeatures: [
      async ({ platformFeatures, workerAdmin }, use, testInfo) => {
        const reasons: string[] = [];
        for (const { feature, path } of Object.values(platformFeatures)) {
          if ((await workerAdmin.get(path)).status === NOT_FOUND) {
            reasons.push(`The platform does not have the ${feature}`);
          }
        }
        testInfo.skip(reasons.length > 0, reasons.join("; "));
        await use(undefined);
      },
      { auto: true, box: true },
    ],
  });

export { expect } from "./expect.ts";
