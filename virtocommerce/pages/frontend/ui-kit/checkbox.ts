import type { Locator } from "@playwright/test";

/**
 * Checkbox (`VcCheckbox`) inside `scope`, as the label to click: its indicator covers the input.
 *
 * @param input - The input of the checkbox, found from the page and not from `scope`, such as `page.getByTestId(…)`.
 */
export function checkbox(scope: Locator, input: Locator): Locator {
  return scope.locator("label").filter({ has: input });
}
