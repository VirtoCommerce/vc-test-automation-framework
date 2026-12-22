import type { Customer } from "@fixtures";
import type { FoundOrderFragment } from "@graphql/generated/graphql.ts";

import { uniqueWord } from "@builders/order.ts";
import { expect, test } from "@fixtures";
import { SearchOrdersDocument, SearchOrganizationOrdersDocument } from "@graphql/generated/graphql.ts";
import { MODULES } from "@modules";
import { requireDefined } from "@virtocommerce/test-automation-framework/core";

const PRODUCT_ID = "product-smartphone-samsung-galaxy-a57-5g";
const OTHER_PRODUCT_ID = "product-sodimm-crucial-ddr4-2400-8gb";
const PRICE = 10;
const ORDERS_PAGE_SIZE = 20;

test.describe("order search by product (customer of their own)", () => {
  test.use({ modules: { ordersByProduct: MODULES.ordersByProduct, xOrder: MODULES.xOrder } });

  test("words of one product name find the order and mark only that product's line", async ({ arrange }) => {
    const [shared, distinct] = [uniqueWord(), uniqueWord()];
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    const order = await test.step("arrange: an order of two products that share one word of their names", () =>
      arrange.orders.searchableCustomerOrder(customer, [
        { productId: PRODUCT_ID, price: PRICE, name: `${shared} steel ${distinct}` },
        { productId: OTHER_PRODUCT_ID, price: PRICE, name: `${shared} copper` },
      ]));
    await test.step("arrange: another order with the shared word only", () =>
      arrange.orders.searchableCustomerOrder(customer, [
        { productId: PRODUCT_ID, price: PRICE, name: `${shared} brass` },
      ]));

    const found = await test.step("act: search by both words, in another order", () =>
      searchOrders(customer, `${distinct} ${shared}`));

    await test.step("assert: only the first order is found, with the line that has both words", () => {
      expect(found).toEqual([{ number: order.number, matchedLineItemIds: [order.items[0]?.id] }]);
    });
  });

  test("words of different products mark the line of each product", async ({ arrange }) => {
    const [first, second] = [uniqueWord(), uniqueWord()];
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    const order = await test.step("arrange: an order of three products, two with a searched word", () =>
      arrange.orders.searchableCustomerOrder(customer, [
        { productId: PRODUCT_ID, price: PRICE, name: `${first} steel` },
        { productId: OTHER_PRODUCT_ID, price: PRICE, name: `${second} copper` },
        { productId: PRODUCT_ID, price: PRICE, name: "brass" },
      ]));

    const found = await test.step("act: search by both words", () => searchOrders(customer, `${first} ${second}`));

    await test.step("assert: the order is found with those two lines", () => {
      expect(found.map(({ number }) => number)).toEqual([order.number]);
      expect(found[0]?.matchedLineItemIds.toSorted()).toEqual([order.items[0]?.id, order.items[1]?.id].toSorted());
    });
  });

  test("a SKU in another letter case finds the order and marks the line", async ({ arrange }) => {
    const sku = uniqueWord().toUpperCase();
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    const order = await test.step(`arrange: an order of two products, one with SKU ${sku}`, () =>
      arrange.orders.searchableCustomerOrder(customer, [
        { productId: OTHER_PRODUCT_ID, price: PRICE },
        { productId: PRODUCT_ID, price: PRICE, sku },
      ]));

    const found = await test.step(`act: search by ${sku.toLowerCase()}`, () =>
      searchOrders(customer, sku.toLowerCase()));

    await test.step("assert: the order is found with the line of that SKU", () => {
      expect(found).toEqual([{ number: order.number, matchedLineItemIds: [order.items[1]?.id] }]);
    });
  });

  test("a colleague finds the order in the organization's orders and not in their own", async ({ arrange }) => {
    const word = uniqueWord();
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    const colleague = await test.step("arrange: a colleague in the same organization", () =>
      arrange.customers.customer({ organizationId: customer.organizationId }));
    const order = await test.step("arrange: an order of the customer", () =>
      arrange.orders.searchableCustomerOrder(customer, [{ productId: PRODUCT_ID, price: PRICE, name: word }]));

    const ofOrganization = await test.step("act: the colleague searches the organization's orders", () =>
      searchOrganizationOrders(colleague, word));
    const own = await test.step("act: the colleague searches their own orders", () => searchOrders(colleague, word));

    await test.step("assert: only the organization's orders have the order, with its line marked", () => {
      expect(ofOrganization).toEqual([{ number: order.number, matchedLineItemIds: [order.items[0]?.id] }]);
      expect(own).toEqual([]);
    });
  });

  test("a customer of another organization does not find the order", async ({ arrange }) => {
    const word = uniqueWord();
    const customer = await test.step("arrange: a customer of their own", () => arrange.customers.customer());
    const outsider = await test.step("arrange: a customer of another organization", () => arrange.customers.customer());
    const order = await test.step("arrange: an order of the first customer", () =>
      arrange.orders.searchableCustomerOrder(customer, [{ productId: PRODUCT_ID, price: PRICE, name: word }]));

    const byOwner = await test.step("act: the first customer searches their orders", () =>
      searchOrders(customer, word));
    const byOutsider = await test.step("act: the other customer searches their own and organization's orders", () =>
      Promise.all([searchOrders(outsider, word), searchOrganizationOrders(outsider, word)]));

    await test.step("assert: only the first customer finds the order", () => {
      expect(byOwner.map(({ number }) => number)).toEqual([order.number]);
      expect(byOutsider).toEqual([[], []]);
    });
  });
});

async function searchOrders(customer: Customer, words: string): Promise<FoundOrderFragment[]> {
  const { orders } = await customer.graphql.execute(SearchOrdersDocument, {
    filter: words,
    cultureName: customer.storeContext.cultureName,
    first: ORDERS_PAGE_SIZE,
  });
  return requireDefined(orders?.items, "Order");
}

async function searchOrganizationOrders(customer: Customer, words: string): Promise<FoundOrderFragment[]> {
  const { organizationOrders } = await customer.graphql.execute(SearchOrganizationOrdersDocument, {
    organizationId: customer.organizationId,
    filter: words,
    cultureName: customer.storeContext.cultureName,
    first: ORDERS_PAGE_SIZE,
  });
  return requireDefined(organizationOrders?.items, "Order");
}
