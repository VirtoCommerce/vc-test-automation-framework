---
"@virtocommerce/test-automation-framework": patch
---

`prove-fails` breaks the locator of an assertion whose expected value lives there: under a matcher that needs the
element (`toBeVisible`, `toBeEnabled`, `toHaveText` with a regular expression, …) it changes the text or name literal
of the locator in `expect(...)` (`getByText`, `getByLabel`, `getByPlaceholder`, `getByAltText`, `getByTitle`,
`getByRole`'s `name`, `hasText`), so no element matches. A locator from a variable, a page object or a regular
expression is refused with a line that says nothing on it can be broken and the case is to be counted as reasoned.
