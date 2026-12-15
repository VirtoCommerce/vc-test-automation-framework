---
"@virtocommerce/test-automation-framework": patch
---

QA agents: `prove-fails` breaks the locator state matchers. `toBeDisabled` and `toBeEnabled` swap, and `toBeHidden`
becomes `toBeVisible`; `toBeChecked`, `toBeEditable`, `toBeEmpty`, `toBeFocused` and `toBeInViewport`, and any state
with its options, get `.not`: the state is what the case expects, so it is flipped even when the locator has a name.
`toBeVisible` and `toBeAttached` still break the locator's text or name first, and are flipped only for a locator with
no literal, such as one from a page object. Given the `expect` line of an assertion whose expected value starts on a
later line, the script names the line to prove instead of refusing the shape.
