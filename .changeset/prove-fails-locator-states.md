---
"@virtocommerce/test-automation-framework": patch
---

QA agents: `prove-fails` breaks the locator state matchers (`toBeDisabled` and `toBeEnabled`, `toBeVisible` and
`toBeHidden` swap; `toBeChecked`, `toBeEditable`, `toBeEmpty`, `toBeAttached`, `toBeFocused`, `toBeInViewport`, and
any state with its options, get `.not`), and, given the `expect` line of an assertion whose expected value starts on a
later line, names the line to prove instead of refusing the shape.
