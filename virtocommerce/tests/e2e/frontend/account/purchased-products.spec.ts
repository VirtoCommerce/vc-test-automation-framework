import type { Shopper } from "@fixtures";

import { customerOf } from "@arrange";
import { expect, test } from "@fixtures";
import { GetCartDocument } from "@graphql/generated/graphql.ts";
import { FRONTEND, MODULES } from "@modules";

const SKU = "smartphone-samsung-galaxy-a57-5g";
const SECOND_SKU = "sodimm-crucial-ddr4-2400-8gb";
const THIRD_SKU = "sodimm-kingston-fury-impact-ddr4-3200-8gb";
const LINES = [
  { productId: `product-${SKU}`, price: 10, quantity: 2 },
  { productId: `product-${SECOND_SKU}`, price: 10, quantity: 3 },
  { productId: `product-${THIRD_SKU}`, price: 10, quantity: 1 },
];

test.describe("purchased products in account orders (customer of their own)", () => {
  test.use({
    shopperAs: "customer",
    modules: {
      ordersByProduct: MODULES.ordersByProduct,
      xOrder: MODULES.xOrder,
      xCartPricesSum: MODULES.xCartPricesSum,
    },
    frontendFeatures: { ordersByProduct: FRONTEND.ordersByProduct },
  });
  test.beforeEach(({ arrange, shopper }) => arrange.orders.customerOrder(customerOf(shopper), LINES));

  test("reorder one product", async ({ frontend, shopper }) => {
    const orders = frontend.orders();
    const { purchasedProducts } = orders;
    await test.step("arrange: the items view lists the bought products", async () => {
      await orders.navigate();
      await orders.itemsTab.click();
      await expect(purchasedProducts.rows).toHaveCount(LINES.length);
      await expect(purchasedProducts.productLink(SECOND_SKU)).toBeVisible();
    });

    await test.step("act: reorder the second product", () => purchasedProducts.reorderButton(SECOND_SKU).click());

    await test.step("assert: the cart holds its last ordered quantity and nothing else", async () => {
      await expect.poll(() => cartQuantities(shopper)).toEqual({ [SECOND_SKU]: 3 });
      await expect(purchasedProducts.reorderButton(SECOND_SKU)).toBeHidden();
    });
  });

  test("reorder several selected products", async ({ frontend, shopper }) => {
    const orders = frontend.orders();
    const { purchasedProducts } = orders;
    await test.step("arrange: the items view lists the bought products", async () => {
      await orders.navigate();
      await orders.itemsTab.click();
      await expect(purchasedProducts.rows).toHaveCount(LINES.length);
    });

    await test.step("act: select two products and add them to the cart", async () => {
      await purchasedProducts.productCheckbox(SKU).check();
      await purchasedProducts.productCheckbox(SECOND_SKU).check();
      await purchasedProducts.addSelectedButton.click();
    });

    await test.step("assert: the cart holds the last ordered quantities of the two products", async () => {
      await expect.poll(() => cartQuantities(shopper)).toEqual({ [SKU]: 2, [SECOND_SKU]: 3 });
    });
  });
});

async function cartQuantities(shopper: Shopper): Promise<Record<string, number>> {
  const { cart } = await shopper.graphql.execute(GetCartDocument, shopper.storeContext);
  return Object.fromEntries((cart?.items ?? []).map(({ sku, quantity }) => [sku ?? "", quantity]));
}
