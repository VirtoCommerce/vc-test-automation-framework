import { expect, test } from "@playwright/test";

import { mutateAssertion } from "../../../.claude/checks/prove-fails.mts";

function spec(assertion: string): string {
  return [
    'import { expect, test } from "@playwright/test";',
    "",
    'test("A shopper sees why the sign-in failed", async ({ page }) => {',
    '  const alert = page.getByRole("alert");',
    `  ${assertion}`,
    "});",
    "",
  ].join("\n");
}

function mutated(assertion: string): string {
  return mutateAssertion(spec(assertion), 5, 3).mutated.trim();
}

test.describe("prove-fails on an assertion whose expected value lives in the locator", () => {
  for (const [assertion, broken] of [
    [
      'await expect(page.getByText("The user name or password is wrong")).toBeVisible();',
      'await expect(page.getByText("The user name or password is wrong__mutated__")).toBeVisible();',
    ],
    [
      'await expect(page.getByRole("dialog", { name: "Cart" }).getByLabel(`Quantity`)).toBeVisible();',
      'await expect(page.getByRole("dialog", { name: "Cart" }).getByLabel("Quantity__mutated__")).toBeVisible();',
    ],
    [
      'await expect(page.locator("li").filter({ hasText: "Delivered" })).toBeAttached();',
      'await expect(page.locator("li").filter({ hasText: "Delivered__mutated__" })).toBeAttached();',
    ],
    [
      'await expect(page.getByText("Order placed")).toHaveText(/Order \\d+ placed/);',
      'await expect(page.getByText("Order placed__mutated__")).toHaveText(/Order \\d+ placed/);',
    ],
  ] as const) {
    test(`breaks the text or name of the locator: ${assertion}`, () => {
      expect(mutated(assertion)).toBe(broken);
    });
  }

  test("still changes an expected value written as the matcher's argument rather than the locator", () => {
    expect(mutated('await expect(page.getByText("Order placed")).toHaveText("Order 12 placed");')).toBe(
      'await expect(page.getByText("Order placed")).toHaveText("Order 12 placed__mutated__");',
    );
  });

  for (const [assertion, flipped] of [
    [
      'await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();',
      'await expect(page.getByRole("button", { name: "Sign in" })).toBeDisabled();',
    ],
    ["await expect(alert).toBeVisible();", "await expect(alert).toBeHidden();"],
    [
      "await expect(page.getByText(/password is wrong/)).toBeVisible();",
      "await expect(page.getByText(/password is wrong/)).toBeHidden();",
    ],
    ['await expect(page.getByText("Loading")).toBeHidden();', 'await expect(page.getByText("Loading")).toBeVisible();'],
  ] as const) {
    test(`flips the state of a state matcher, and of a presence matcher whose locator holds no literal: ${assertion}`, () => {
      expect(mutated(assertion)).toBe(flipped);
    });
  }

  for (const assertion of [
    "await expect(alert).toHaveText(/password is wrong/);",
    "await expect(page.getByText(/password/)).toContainText(/wrong/);",
    'await expect(page.getByTestId("sign-in-error")).toHaveText(/wrong/);',
  ]) {
    test(`says that nothing on the line can be broken when the locator holds no literal text: ${assertion}`, () => {
      expect(() => mutated(assertion)).toThrow("Nothing on the line can be broken: count the case as reasoned");
    });
  }

  test("gives the general refusal, not the locator's, to a matcher with two arguments", () => {
    const assertion = 'await expect(page.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/home");';

    expect(() => mutated(assertion)).toThrow("has no assertion it can change");
    expect(() => mutated(assertion)).not.toThrow("count the case as reasoned");
  });
});
