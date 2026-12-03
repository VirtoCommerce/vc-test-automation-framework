import { expect, test } from "@playwright/test";

import { requireDefined, requireFields, uniqueId } from "@/core";

test.describe("requireFields", () => {
  test("returns the value when every field is present", () => {
    const cart = { id: "cart-1", name: "Default" as string | null };

    expect(requireFields(cart, ["id", "name"], "Cart")).toBe(cart);
  });

  test("names the value when it is missing", () => {
    expect(() => requireFields<{ id?: string }, "id">(null, ["id"], "Cart")).toThrow("Cart is missing");
  });

  test("names the fields that are missing, null or empty", () => {
    const cart: { id?: string; name: string | null; code: string } = { name: null, code: "" };

    expect(() => requireFields(cart, ["id", "name", "code"], "Cart")).toThrow("Cart has no id, name, code");
  });
});

test.describe("requireDefined", () => {
  test("returns the entries", () => {
    expect(requireDefined([1, 2], "Section")).toEqual([1, 2]);
  });

  test("names the entry that is missing", () => {
    expect(() => requireDefined([1, null], "Section")).toThrow("Section #2 is missing");
    expect(() => requireDefined(undefined, "Section")).toThrow("Section is missing");
  });
});

test.describe("uniqueId", () => {
  test("starts with the prefix and differs between calls", () => {
    const first = uniqueId("test-cart");

    expect(first).toMatch(/^test-cart-[0-9a-f]{8}$/);
    expect(uniqueId("test-cart")).not.toBe(first);
  });
});
