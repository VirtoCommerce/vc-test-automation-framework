import type { Frontend } from "@pages/frontend/frontend.ts";

import { expect, test } from "@fixtures";
import { GetShoppingListDocument } from "@graphql/generated/graphql.ts";
import { whenGraphql } from "@pages/shared/responses.ts";

import { FRONTEND } from "../../../../modules.ts";

const SMARTPHONES = "smartphones";
const PRODUCT = { id: "product-smartphone-samsung-galaxy-a57-5g", sku: "smartphone-samsung-galaxy-a57-5g" } as const;
const FAMILY_SKU = "smartphone-google-pixel-10-frost";
const VARIATION = {
  id: "product-smartphone-google-pixel-10-indigo",
  sku: "smartphone-google-pixel-10-indigo",
  path: "smartphones/google-pixel-10-indigo",
} as const;
const PHONE_VIEWPORT = { width: 390, height: 844 } as const;
const ADD_TO_LIST_SOURCES = [
  {
    source: "the category grid",
    sku: PRODUCT.sku,
    open: async (frontend: Frontend) => {
      const category = frontend.category(SMARTPHONES);
      await category.navigate();
      await (await category.scrollToProduct(PRODUCT.sku)).addToListButton.click();
    },
  },
  {
    source: "the category list",
    sku: FAMILY_SKU,
    open: async (frontend: Frontend) => {
      const category = frontend.category(SMARTPHONES);
      await category.navigate();
      await category.listViewTab.click();
      await (await category.scrollToProduct(FAMILY_SKU)).addToListButton.click();
    },
  },
  {
    source: "the product page",
    sku: VARIATION.sku,
    open: async (frontend: Frontend) => {
      const product = frontend.product(VARIATION.path);
      await product.navigate();
      await product.addToListButton.click();
    },
  },
] as const;

test.describe("list items (customer of their own)", () => {
  test.use({ shopperAs: "customer" });

  for (const { source, sku, open } of ADD_TO_LIST_SOURCES) {
    test(`add a product to a list from ${source}`, async ({ frontend, page, shopper, arrange }) => {
      const list = await test.step("arrange: an empty list", () => arrange.carts.shoppingList(shopper));
      const modal = frontend.addToListsModal;

      await test.step(`arrange: open the add-to-list modal from ${source}`, async () => {
        await open(frontend);
        await expect(modal.root).toBeVisible();
      });

      await test.step("act: tick the list and save", async () => {
        await modal.listCheckbox(list.id).click();
        await whenGraphql(page, "AddWishlistBulkItem", () => modal.saveButton.click());
      });

      await test.step(`assert: the list holds ${sku}`, async () => {
        await expect(modal.root).toBeHidden();
        const { wishlist } = await shopper.graphql.execute(GetShoppingListDocument, { listId: list.id });
        expect(wishlist?.items?.map((item) => item?.sku)).toEqual([sku]);
      });
    });
  }

  test("take a product off a list from the add-to-list modal", async ({ frontend, page, shopper, arrange }) => {
    const list = await test.step(`arrange: a list with ${PRODUCT.sku}`, () =>
      arrange.carts.shoppingList(shopper, [{ productId: PRODUCT.id, quantity: 1 }]));
    const modal = frontend.addToListsModal;
    const category = frontend.category(SMARTPHONES);

    await test.step("arrange: open the add-to-list modal from the category grid", async () => {
      await category.navigate();
      await (await category.scrollToProduct(PRODUCT.sku)).addToListButton.click();
      await expect(modal.root).toBeVisible();
    });

    await test.step("act: untick the list and save", async () => {
      await modal.listWithProductCheckbox(list.id).click();
      await whenGraphql(page, "DeleteWishlistItem", () => modal.saveButton.click());
    });

    await test.step("assert: the list is empty", async () => {
      await expect(modal.root).toBeHidden();
      const { wishlist } = await shopper.graphql.execute(GetShoppingListDocument, { listId: list.id });
      expect(wishlist?.items).toEqual([]);
    });
  });

  test("add every product of a list to the cart", async ({ frontend, page, shopper, arrange }) => {
    const list = await test.step("arrange: a list with two products", () =>
      arrange.carts.shoppingList(shopper, [
        { productId: PRODUCT.id, quantity: 1 },
        { productId: VARIATION.id, quantity: 1 },
      ]));
    const listPage = frontend.list(list.id);
    const cart = frontend.cart();

    await test.step("arrange: open the list", async () => {
      await listPage.navigate();
      await expect(listPage.lineItems).toHaveCount(2);
    });

    await test.step("act: add all products to the cart", () =>
      whenGraphql(page, "AddItemsCart", () => listPage.addAllToCartButton.click()));

    await test.step("assert: the cart holds both products", async () => {
      await expect(listPage.cartQuantityLabel).toHaveText("2");
      await cart.navigate();
      await expect(cart.lineItems).toHaveCount(2);
      await expect(cart.lineItem(PRODUCT.sku).root).toBeVisible();
      await expect(cart.lineItem(VARIATION.sku).root).toBeVisible();
    });
  });
});

test.describe("list items on a phone (customer of their own)", () => {
  test.use({ shopperAs: "customer", frontendFeatures: { productRowMenu: FRONTEND.productRowMenu } });

  test("add a product to a list from its actions menu in the category list", async ({
    frontend,
    page,
    shopper,
    arrange,
  }) => {
    const list = await test.step("arrange: an empty list", () => arrange.carts.shoppingList(shopper));
    const category = frontend.category(SMARTPHONES);
    const modal = frontend.addToListsModal;

    const product = await test.step(`arrange: find ${PRODUCT.sku} in the category list on a phone`, async () => {
      await page.setViewportSize(PHONE_VIEWPORT);
      await category.navigate();
      await category.listViewTab.click();
      await expect(category.listView).toBeVisible();
      return category.scrollToProduct(PRODUCT.sku);
    });

    await test.step("act: choose Add to list in the product's actions menu", async () => {
      await product.menuButton.click();
      await product.addToListMenuItem.click();
      await expect(modal.root).toBeVisible();
    });

    await test.step("act: tick the list and save", async () => {
      await modal.listCheckbox(list.id).click();
      await whenGraphql(page, "AddWishlistBulkItem", () => modal.saveButton.click());
    });

    await test.step(`assert: the list holds ${PRODUCT.sku}`, async () => {
      await expect(modal.root).toBeHidden();
      const { wishlist } = await shopper.graphql.execute(GetShoppingListDocument, { listId: list.id });
      expect(wishlist?.items?.map((item) => item?.sku)).toEqual([PRODUCT.sku]);
    });
  });
});
