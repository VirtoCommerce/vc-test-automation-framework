import { expect, test } from "@playwright/test";

import { createUndoList } from "@/fixtures";

test.describe("createUndoList", () => {
  test("runs the actions last first", async () => {
    const undo = createUndoList();
    const order: string[] = [];
    undo.later("first", async () => order.push("first"));
    undo.later("second", async () => order.push("second"));

    await undo.cleanUp();

    expect(order).toEqual(["second", "first"]);
  });

  test("runs every action and fails with the failures of all of them", async () => {
    const undo = createUndoList();
    const ran: string[] = [];
    undo.later("delete the cart", () => Promise.reject(new Error("cart gone")));
    undo.later("delete the user", async () => ran.push("user"));
    undo.later("delete the order", () => Promise.reject(new Error("order locked")));

    const failure = await undo.cleanUp().catch((error: unknown) => error);

    expect(ran).toEqual(["user"]);
    expect(failure).toBeInstanceOf(Error);
    expect(String(failure)).toContain("delete the order: order locked");
    expect(String(failure)).toContain("delete the cart: cart gone");
  });

  test("runs an action once, even when cleanUp is called again", async () => {
    const undo = createUndoList();
    let runs = 0;
    undo.later("delete the cart", async () => {
      runs += 1;
    });

    await undo.cleanUp();
    await undo.cleanUp();

    expect(runs).toBe(1);
  });
});
