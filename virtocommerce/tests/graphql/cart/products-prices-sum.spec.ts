import { expect, test } from "@fixtures";
import { GetCartDocument, ProductsPricesSumDocument } from "@graphql/generated/graphql.ts";
import { lineItemOf } from "@graphql/line-items.ts";
import { MODULES } from "@modules";
import { requireFields } from "@virtocommerce/test-automation-framework/core";

const PRODUCT_ID = "product-smartphone-samsung-galaxy-a57-5g";
const OTHER_PRODUCT_ID = "product-sodimm-crucial-ddr4-2400-8gb";
const UNKNOWN_PRODUCT_ID = "no-such-product";

test.describe("products prices sum (customer of their own)", () => {
  test.use({ shopperAs: "customer", modules: { xCartPricesSum: MODULES.xCartPricesSum } });

  test("the sum equals a cart of the same products and creates no cart", async ({ shopper, arrange }) => {
    const { storeId, currencyCode, cultureName } = shopper.storeContext;
    const items = [
      { productId: PRODUCT_ID, quantity: 2 },
      { productId: OTHER_PRODUCT_ID, quantity: 3 },
    ];

    const { productsPricesSum } = await test.step("act: sum up two products", () =>
      shopper.graphql.execute(ProductsPricesSumDocument, { storeId, currencyCode, cultureName, items }));
    const { cart: cartAfterSum } = await test.step("act: get the shopper's cart", () =>
      shopper.graphql.execute(GetCartDocument, shopper.storeContext));
    const cart = await test.step("act: add the same products to a cart", () => arrange.carts.cart(shopper, items));

    await test.step("assert: the sum left the cart empty", () => {
      expect(cartAfterSum?.items ?? []).toEqual([]);
    });
    await test.step("assert: the total, the discount and every line equal the cart's", () => {
      const sum = requireFields(productsPricesSum, ["total", "items"], "The sum");
      expect(sum.total.amount).toBeGreaterThan(0);
      expect(sum.total.amount).toBeCloseTo(requireFields(cart.total, ["amount"], "Cart total").amount, 2);
      expect(sum.discountTotal.amount).toBeCloseTo(
        requireFields(cart.discountTotal, ["amount"], "Cart discount").amount,
        2,
      );
      expect(
        sum.items.map(({ productId, quantity, extendedPrice }) => [productId, quantity, extendedPrice.amount]),
      ).toEqual(
        items.map(({ productId, quantity }) => [
          productId,
          quantity,
          lineItemOf(cart, productId).extendedPrice?.amount,
        ]),
      );
      expect(sum.validationErrors).toEqual([]);
    });
  });

  test("a product given twice is summed up as one line", async ({ shopper }) => {
    const { storeId, currencyCode, cultureName } = shopper.storeContext;
    const context = { storeId, currencyCode, cultureName };

    const { productsPricesSum: once } = await test.step("act: sum up 5 units in one item", () =>
      shopper.graphql.execute(ProductsPricesSumDocument, {
        ...context,
        items: [{ productId: PRODUCT_ID, quantity: 5 }],
      }));
    const { productsPricesSum: twice } = await test.step("act: sum up 2 and 3 units of the same product", () =>
      shopper.graphql.execute(ProductsPricesSumDocument, {
        ...context,
        items: [
          { productId: PRODUCT_ID, quantity: 2 },
          { productId: PRODUCT_ID, quantity: 3 },
        ],
      }));

    await test.step("assert: both sums are one line of 5 units with the same total", () => {
      expect(twice?.items).toEqual([expect.objectContaining({ productId: PRODUCT_ID, quantity: 5 })]);
      expect(twice).toEqual(once);
    });
  });

  test("a product that cannot be bought is reported and left out of the total", async ({ shopper }) => {
    const { storeId, currencyCode, cultureName } = shopper.storeContext;
    const context = { storeId, currencyCode, cultureName };
    const known = { productId: PRODUCT_ID, quantity: 1 };

    const { productsPricesSum: expected } = await test.step("act: sum up one product", () =>
      shopper.graphql.execute(ProductsPricesSumDocument, { ...context, items: [known] }));
    const { productsPricesSum: sum } = await test.step("act: sum it up together with an unknown product", () =>
      shopper.graphql.execute(ProductsPricesSumDocument, {
        ...context,
        items: [known, { productId: UNKNOWN_PRODUCT_ID, quantity: 1 }],
      }));

    await test.step("assert: the unknown product has an error, and the total is the known product's", () => {
      expect(sum?.validationErrors).toEqual([expect.objectContaining({ objectId: UNKNOWN_PRODUCT_ID })]);
      expect(sum?.total.amount).toBeGreaterThan(0);
      expect(sum?.total).toEqual(expected?.total);
    });
  });
});
