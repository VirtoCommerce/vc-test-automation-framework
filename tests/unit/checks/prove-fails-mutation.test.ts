import { expect, test } from "@playwright/test";

import { mutateAssertion } from "../../../.claude/checks/prove-fails.mts";

function specWith(...body: string[]): string {
  return [
    'import { expect, test } from "@playwright/test";',
    'test("t", async ({ page }) => {',
    ...body,
    "});",
    "",
  ].join("\n");
}

test.describe("mutateAssertion: locator state matchers", () => {
  for (const [assertion, mutated] of [
    ["await expect(button).toBeDisabled();", "await expect(button).toBeEnabled();"],
    ["await expect(button).toBeEnabled();", "await expect(button).toBeDisabled();"],
    ["await expect(banner).toBeVisible();", "await expect(banner).toBeHidden();"],
    ["await expect(banner).toBeHidden();", "await expect(banner).toBeVisible();"],
    ["await expect(box).toBeChecked();", "await expect(box).not.toBeChecked();"],
    ["await expect(field).toBeEditable();", "await expect(field).not.toBeEditable();"],
    ["await expect(list).toBeEmpty();", "await expect(list).not.toBeEmpty();"],
    ["await expect(row).toBeAttached();", "await expect(row).not.toBeAttached();"],
    ["await expect(field).toBeFocused();", "await expect(field).not.toBeFocused();"],
    ["await expect(footer).toBeInViewport();", "await expect(footer).not.toBeInViewport();"],
    ["await expect(box).not.toBeChecked();", "await expect(box).toBeChecked();"],
    [
      "await expect(banner).toBeVisible({ timeout: 5000 });",
      "await expect(banner).not.toBeVisible({ timeout: 5000 });",
    ],
    ["await expect(box).toBeChecked({ checked: false });", "await expect(box).not.toBeChecked({ checked: false });"],
  ] as const) {
    test(`breaks ${assertion}`, () => {
      const result = mutateAssertion(specWith(`  ${assertion}`), 3);

      expect(result.mutated).toBe(`  ${mutated}`);
    });
  }
});

test.describe("mutateAssertion: an expected value that starts on a later line", () => {
  const source = specWith("  expect(body).toEqual(", '    { status: "Confirmed" },', "  );");

  test("changes the value when given the line where it starts", () => {
    expect(mutateAssertion(source, 4).mutated).toBe('    { status: "Confirmed__mutated__" },');
  });

  test("refuses the expect line and names the line of the value", () => {
    expect(() => mutateAssertion(source, 3)).toThrow(
      "prove-fails: line 3 starts an assertion whose expected value starts on line 4: give line 4, the line of the value the proof changes",
    );
  });

  test("still refuses an expect line whose later value it could not change either", () => {
    const call = specWith("  expect(total).toBe(", "    quantityOf(order),", "  );");

    expect(() => mutateAssertion(call, 3)).toThrow("line 3 has no assertion it can change");
  });
});
