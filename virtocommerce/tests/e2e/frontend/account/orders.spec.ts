import { customerOf } from "@arrange";
import { uniqueWord } from "@builders/order.ts";
import { expect, test } from "@fixtures";
import { GetCartDocument } from "@graphql/generated/graphql.ts";
import { FRONTEND, MODULES } from "@modules";

const SKU = "smartphone-samsung-galaxy-a57-5g";
const SECOND_SKU = "sodimm-crucial-ddr4-2400-8gb";
const THIRD_SKU = "sodimm-kingston-fury-impact-ddr4-3200-8gb";
const PRICE = 10;
const VIEW_ORGANIZATION_ORDERS = "xapi:my_organization:order:view";

test.describe("account orders (customer of their own)", () => {
  test.use({
    shopperAs: "customer",
    modules: {
      ordersByProduct: MODULES.ordersByProduct,
      xOrder: MODULES.xOrder,
      xCartPricesSum: MODULES.xCartPricesSum,
    },
    frontendFeatures: { ordersByProduct: FRONTEND.ordersByProduct },
  });

  test("a search by product finds the order and shows the matched line first", async ({
    frontend,
    shopper,
    arrange,
  }) => {
    const customer = customerOf(shopper);
    const [searched, other] = [`${uniqueWord()} bolt`, "Copper nut"];
    const order = await test.step("arrange: an order with the searched product on its second line", () =>
      arrange.orders.searchableCustomerOrder(customer, [
        { productId: `product-${SKU}`, price: PRICE, name: other },
        { productId: `product-${SECOND_SKU}`, price: PRICE, name: searched },
      ]));
    await test.step("arrange: an order without the searched product", () =>
      arrange.orders.searchableCustomerOrder(customer, [{ productId: `product-${SKU}`, price: PRICE, name: other }]));
    const orders = frontend.orders();
    const row = orders.order(order.number);
    await test.step("arrange: both orders are listed", async () => {
      await orders.navigate();
      await expect(orders.rows).toHaveCount(2);
    });

    await test.step(`act: search "${searched}"`, () => orders.search(searched));

    await test.step("assert: only the order with the product is listed, and it names the product", async () => {
      await expect(orders.rows).toHaveCount(1);
      await expect(row.itemsLabel).toContainText(searched);
      await expect(row.itemsLabel).not.toContainText(other);
    });
    await test.step("assert: the lines of the order start with the product", async () => {
      await row.expandLines();
      await expect(row.lineNames).toHaveText([searched, other]);
    });
  });

  test("reorder chosen lines of an order with another quantity", async ({ frontend, shopper, arrange }) => {
    const order = await test.step("arrange: an order of three products", () =>
      arrange.orders.searchableCustomerOrder(customerOf(shopper), [
        { productId: `product-${SKU}`, price: PRICE, quantity: 2 },
        { productId: `product-${SECOND_SKU}`, price: PRICE, quantity: 2 },
        { productId: `product-${THIRD_SKU}`, price: PRICE },
      ]));
    const orders = frontend.orders();
    const { reorderModal } = orders;
    await test.step("arrange: the reorder popup with every line selected", async () => {
      await orders.navigate();
      await orders.order(order.number).reorderButton.click();
      await expect(reorderModal.lines).toHaveCount(3);
      await expect(reorderModal.lineCheckbox(THIRD_SKU)).toBeChecked();
    });

    await test.step("act: leave out the third product, take 4 of the second and add to the cart", async () => {
      await reorderModal.lineCheckbox(THIRD_SKU).uncheck();
      await reorderModal.lineQuantity(SECOND_SKU).setQuantity(4);
      await reorderModal.addButton.click();
    });

    await test.step("assert: the popup closes, and the cart holds the two products", async () => {
      await expect(reorderModal.root).toBeHidden();
      const { cart } = await shopper.graphql.execute(GetCartDocument, shopper.storeContext);
      expect(new Map(cart?.items.map(({ sku, quantity }) => [sku, quantity]))).toEqual(
        new Map([
          [SKU, 2],
          [SECOND_SKU, 4],
        ]),
      );
    });
  });

  test("status chips filter the orders", async ({ frontend, shopper, arrange }) => {
    const customer = customerOf(shopper);
    const lines = [{ productId: `product-${SKU}`, price: PRICE }];
    const [created, completed] = await test.step("arrange: two new orders and a completed one", async () => [
      await arrange.orders.searchableCustomerOrder(customer, lines, "New"),
      await arrange.orders.searchableCustomerOrder(customer, lines, "Completed"),
      await arrange.orders.searchableCustomerOrder(customer, lines, "New"),
    ]);
    const orders = frontend.orders();
    await test.step("arrange: every order is listed, and the chips count them by status", async () => {
      await orders.navigate();
      await expect(orders.rows).toHaveCount(3);
      await expect(orders.statusCount("New")).toHaveText("2");
      await expect(orders.statusCount("Completed")).toHaveText("1");
    });

    await test.step("act: click the chip of completed orders", () => orders.statusChip("Completed").click());
    await test.step("assert: only the completed order is listed", async () => {
      await expect(orders.rows).toHaveCount(1);
      await expect(orders.order(completed.number).root).toBeVisible();
    });

    await test.step("act: click the chip again", () => orders.statusChip("Completed").click());
    await test.step("assert: every order is listed again", async () => {
      await expect(orders.rows).toHaveCount(3);
      await expect(orders.order(created.number).root).toBeVisible();
    });
  });
});

test.describe("account orders of the organization (anonymous, then signing in)", () => {
  test.use({
    modules: {
      ordersByProduct: MODULES.ordersByProduct,
      xOrder: MODULES.xOrder,
      xCartPricesSum: MODULES.xCartPricesSum,
    },
    frontendFeatures: { ordersByProduct: FRONTEND.ordersByProduct },
  });

  test("a customer who may view the organization's orders switches between all and own ones", async ({
    frontend,
    page,
    arrange,
  }) => {
    const customer = await test.step("arrange: a customer who may view the organization's orders", async () =>
      arrange.customers.customer({ role: await arrange.security.role([VIEW_ORGANIZATION_ORDERS]) }));
    const colleague = await test.step("arrange: a colleague in the same organization", () =>
      arrange.customers.customer({ organizationId: customer.organizationId }));
    const lines = [{ productId: `product-${SKU}`, price: PRICE }];
    const own = await test.step("arrange: an order of the customer", () =>
      arrange.orders.searchableCustomerOrder(customer, lines));
    const ofColleague = await test.step("arrange: an order of the colleague", () =>
      arrange.orders.searchableCustomerOrder(colleague, lines));
    const signIn = frontend.signIn();
    const orders = frontend.orders();
    await test.step(`arrange: ${customer.credentials.username} is signed in and sees their own order`, async () => {
      await signIn.navigate();
      await signIn.signIn(customer.credentials.username, customer.credentials.password);
      await page.waitForURL((url) => !url.pathname.startsWith(signIn.path));
      await orders.navigate();
      await expect(orders.rows).toHaveCount(1);
      await expect(orders.order(own.number).root).toBeVisible();
    });

    await test.step("act: open all orders", () => orders.organizationOrdersLink.click());
    await test.step("assert: the orders of both are listed", async () => {
      await expect(orders.rows).toHaveCount(2);
      await expect(orders.order(ofColleague.number).root).toBeVisible();
    });

    await test.step("act: open my orders", () => orders.ownOrdersLink.click());
    await test.step("assert: only the customer's order is listed", async () => {
      await expect(orders.rows).toHaveCount(1);
      await expect(orders.order(own.number).root).toBeVisible();
    });
  });
});
