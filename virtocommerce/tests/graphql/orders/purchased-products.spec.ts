import type { Customer } from "@fixtures";
import type { PurchasedProductFragment, PurchasedProductsQueryVariables } from "@graphql/generated/graphql.ts";

import { uniqueWord } from "@builders/order.ts";
import { expect, test } from "@fixtures";
import {
  OrderDocument,
  OrganizationPurchasedProductsDocument,
  ProductDocument,
  PurchasedProductsDocument,
} from "@graphql/generated/graphql.ts";
import { MODULES } from "@modules";
import { requireDefined, requireFields } from "@virtocommerce/test-automation-framework/core";

const PRODUCT_ID = "product-smartphone-samsung-galaxy-a57-5g";
const SECOND_PRODUCT_ID = "product-sodimm-crucial-ddr4-2400-8gb";
const THIRD_PRODUCT_ID = "product-sodimm-kingston-fury-impact-ddr4-3200-8gb";
const OUT_OF_STOCK_PRODUCT_ID = "product-sodimm-crucial-ddr5-5600-16gb";
const PRICE = 10;
const PAGE_SIZE = 20;
const ACCESS_DENIED = /Forbidden|Access denied/;
const SORTS = [
  { sort: "lastOrderedDate:desc", names: ["alpha", "gamma", "beta"] },
  { sort: "lastOrderedDate:asc", names: ["beta", "gamma", "alpha"] },
  { sort: "quantity:desc", names: ["gamma", "alpha", "beta"] },
  { sort: "quantity:asc", names: ["beta", "alpha", "gamma"] },
  { sort: "name:asc", names: ["alpha", "beta", "gamma"] },
  { sort: "name:desc", names: ["gamma", "beta", "alpha"] },
  { sort: "ordersCount:desc;name:asc", names: ["beta", "alpha", "gamma"] },
] as const;

test.describe("purchased products (customer of their own)", () => {
  test.use({ modules: { ordersByProduct: MODULES.ordersByProduct, xOrder: MODULES.xOrder } });

  test("orders of one product add up, without the cancelled one", async ({ arrange }) => {
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    const first = await test.step("arrange: an order of 2 units", () =>
      arrange.orders.customerOrder(customer, [{ productId: PRODUCT_ID, price: 10, quantity: 2 }]));
    const second = await test.step("arrange: a later order of 3 units at another price", () =>
      arrange.orders.customerOrder(customer, [{ productId: PRODUCT_ID, price: 12, quantity: 3 }]));
    const cancelled = await test.step("arrange: the latest order, cancelled", () =>
      arrange.orders.customerOrder(customer, [{ productId: PRODUCT_ID, price: 99, quantity: 7 }], "Cancelled"));
    const { order } = await test.step("arrange: the date of the second order", () =>
      customer.graphql.execute(OrderDocument, { number: second.number }));

    const { items } = await test.step("act: get the purchased products", () => purchasedProducts(customer));

    await test.step("assert: the counts, last price and last date come from the two orders", () => {
      expect(items).toEqual([
        expect.objectContaining({
          productId: PRODUCT_ID,
          ordersCount: 2,
          quantity: 5,
          lastQuantity: 3,
          lastPlacedPrice: expect.objectContaining({ amount: 12 }),
          lastOrderedDate: requireFields(order, ["createdDate"], "The second order").createdDate,
        }),
      ]);
    });
    await test.step("assert: the history lists every order, newest first, with the cancelled one marked", () => {
      expect(items[0]?.orders).toEqual([
        historyLine(cancelled.number, { quantity: 7, price: 99, isCancelled: true }),
        historyLine(second.number, { quantity: 3, price: 12, isCancelled: false }),
        historyLine(first.number, { quantity: 2, price: 10, isCancelled: false }),
      ]);
    });
  });

  test("a search by name or SKU narrows the products and the quick filter counts", async ({ arrange }) => {
    const [word, sku] = [uniqueWord(), uniqueWord()];
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    await test.step("arrange: an order of three products", () =>
      arrange.orders.customerOrder(customer, [
        { productId: PRODUCT_ID, price: PRICE, name: `steel ${word} bolt` },
        { productId: SECOND_PRODUCT_ID, price: PRICE, sku },
        { productId: THIRD_PRODUCT_ID, price: PRICE },
      ]));

    const all = await test.step("act: get the purchased products", () => purchasedProducts(customer));
    const byName = await test.step("act: search by two words of a name", () =>
      purchasedProducts(customer, { keyword: `bolt ${word}` }));
    const bySku = await test.step("act: search by a SKU", () => purchasedProducts(customer, { keyword: sku }));

    await test.step("assert: each search finds its product, and the counts follow", () => {
      expect([all, byName, bySku].map(({ totalCount }) => totalCount)).toEqual([3, 1, 1]);
      expect([all, byName, bySku].map(({ counts }) => counts.get("all"))).toEqual([3, 1, 1]);
      expect(byName.items.map(({ productId }) => productId)).toEqual([PRODUCT_ID]);
      expect(bySku.items.map(({ productId }) => productId)).toEqual([SECOND_PRODUCT_ID]);
    });
  });

  test("products are sorted by every field and split into pages", async ({ arrange }) => {
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    await test.step("arrange: three products that every sort puts in another order", async () => {
      const beta = { productId: SECOND_PRODUCT_ID, price: PRICE, name: "beta" };
      await arrange.orders.customerOrder(customer, [beta]);
      await arrange.orders.customerOrder(customer, [beta]);
      await arrange.orders.customerOrder(customer, [
        { productId: THIRD_PRODUCT_ID, price: PRICE, name: "gamma", quantity: 5 },
      ]);
      await arrange.orders.customerOrder(customer, [
        { productId: PRODUCT_ID, price: PRICE, name: "alpha", quantity: 3 },
      ]);
    });

    for (const { sort, names } of SORTS) {
      await test.step(`act and assert: sort by ${sort}`, async () => {
        expect(namesOf(await purchasedProducts(customer, { sort }))).toEqual(names);
      });
    }

    await test.step("act and assert: the latest order comes first without a sort", async () => {
      expect(namesOf(await purchasedProducts(customer))).toEqual(["alpha", "gamma", "beta"]);
    });
    await test.step("act and assert: pages of two hold two products and the last one", async () => {
      const firstPage = await purchasedProducts(customer, { sort: "name:asc", first: 2 });
      const secondPage = await purchasedProducts(customer, { sort: "name:asc", first: 2, after: "2" });
      expect([firstPage, secondPage].map(namesOf)).toEqual([["alpha", "beta"], ["gamma"]]);
      expect([firstPage, secondPage].map(({ totalCount }) => totalCount)).toEqual([3, 3]);
    });
  });

  test("the price filter keeps products whose catalog price changed since the order", async ({ arrange }) => {
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    const price = await test.step("arrange: the catalog price of a product", async () => {
      const { product } = await customer.graphql.execute(ProductDocument, { ...customer.storeContext, id: PRODUCT_ID });
      return requireFields(product?.price?.list, ["amount"], "The catalog price").amount;
    });
    await test.step("arrange: that product bought at its catalog price, and one at a price of the past", () =>
      arrange.orders.customerOrder(customer, [
        { productId: PRODUCT_ID, price },
        { productId: SECOND_PRODUCT_ID, price: 0.5 },
      ]));

    const { items, counts } = await test.step("act: get the products with a changed price", () =>
      purchasedProducts(customer, { quickFilter: "priceChanged" }));

    await test.step("assert: only the second product is listed, and the count is the same", () => {
      expect(items).toEqual([expect.objectContaining({ productId: SECOND_PRODUCT_ID, isPriceChanged: true })]);
      expect([counts.get("all"), counts.get("priceChanged")]).toEqual([2, 1]);
    });
  });

  test("the stock filter keeps products that run out", async ({ arrange }) => {
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    await test.step("arrange: an order of a product in stock and one out of stock", () =>
      arrange.orders.customerOrder(customer, [
        { productId: PRODUCT_ID, price: PRICE },
        { productId: OUT_OF_STOCK_PRODUCT_ID, price: PRICE },
      ]));

    const { items, counts } = await test.step("act: get the products with low stock", () =>
      purchasedProducts(customer, { quickFilter: "lowStock" }));

    await test.step("assert: only the product out of stock is listed, and the count is the same", () => {
      expect(items).toEqual([expect.objectContaining({ productId: OUT_OF_STOCK_PRODUCT_ID, isLowStock: true })]);
      expect([counts.get("all"), counts.get("lowStock")]).toEqual([2, 1]);
    });
  });

  test("a customer sees their own purchases, and the organization's on request", async ({ arrange }) => {
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    const colleague = await test.step("arrange: a colleague in the same organization", () =>
      arrange.customers.customer({ organizationId: customer.organizationId }));
    await test.step("arrange: an order of each", async () => {
      await arrange.orders.customerOrder(customer, [{ productId: PRODUCT_ID, price: PRICE, quantity: 2 }]);
      await arrange.orders.customerOrder(colleague, [
        { productId: PRODUCT_ID, price: PRICE, quantity: 3 },
        { productId: SECOND_PRODUCT_ID, price: PRICE },
      ]);
    });

    const own = await test.step("act: get the customer's purchased products", () => purchasedProducts(customer));
    const ofOrganization = await test.step("act: get the organization's purchased products", () =>
      organizationPurchasedProducts(customer, customer.organizationId));

    await test.step("assert: their own list has only their order", () => {
      expect(own.items.map(({ productId, quantity }) => [productId, quantity])).toEqual([[PRODUCT_ID, 2]]);
    });
    await test.step("assert: the organization's list sums up the orders of both", () => {
      expect(new Map(ofOrganization.items.map(({ productId, quantity }) => [productId, quantity]))).toEqual(
        new Map([
          [PRODUCT_ID, 5],
          [SECOND_PRODUCT_ID, 1],
        ]),
      );
    });
  });

  test("purchased products of another organization are refused", async ({ arrange }) => {
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    const outsider = await test.step("arrange: a customer of another organization", () => arrange.customers.customer());

    await test.step("act and assert: the other customer is denied access", () =>
      expect(organizationPurchasedProducts(outsider, customer.organizationId)).rejects.toThrow(ACCESS_DENIED));
  });
});

type PurchasedProductsOptions = Omit<PurchasedProductsQueryVariables, "storeId" | "currencyCode" | "cultureName">;

interface PurchasedProductsPage {
  readonly totalCount: number | null;
  readonly counts: ReadonlyMap<string, number>;
  readonly items: PurchasedProductFragment[];
}

interface PurchasedProductsResult {
  readonly totalCount: number | null;
  readonly quickFilters: readonly { readonly name: string; readonly count: number }[];
  readonly items: readonly (PurchasedProductFragment | null)[] | null;
}

async function purchasedProducts(
  customer: Customer,
  options: PurchasedProductsOptions = {},
): Promise<PurchasedProductsPage> {
  const { storeId, currencyCode, cultureName } = customer.storeContext;
  const { purchasedProducts: result } = await customer.graphql.execute(PurchasedProductsDocument, {
    storeId,
    currencyCode,
    cultureName,
    first: PAGE_SIZE,
    ...options,
  });
  return pageOf(result);
}

async function organizationPurchasedProducts(
  customer: Customer,
  organizationId: string,
): Promise<PurchasedProductsPage> {
  const { storeId, currencyCode, cultureName } = customer.storeContext;
  const { organizationPurchasedProducts: result } = await customer.graphql.execute(
    OrganizationPurchasedProductsDocument,
    { organizationId, storeId, currencyCode, cultureName, first: PAGE_SIZE },
  );
  return pageOf(result);
}

function pageOf(result: PurchasedProductsResult | null): PurchasedProductsPage {
  const { quickFilters, items, totalCount } = requireFields(result, ["quickFilters", "items"], "Purchased products");
  return {
    totalCount,
    counts: new Map(quickFilters.map(({ name, count }) => [name, count])),
    items: requireDefined(items, "Purchased product"),
  };
}

function namesOf({ items }: PurchasedProductsPage): (string | null)[] {
  return items.map(({ name }) => name);
}

function historyLine(
  orderNumber: string,
  { quantity, price, isCancelled }: { quantity: number; price: number; isCancelled: boolean },
): unknown {
  return expect.objectContaining({
    orderNumber,
    quantity,
    isCancelled,
    placedPrice: expect.objectContaining({ amount: price }),
  });
}
