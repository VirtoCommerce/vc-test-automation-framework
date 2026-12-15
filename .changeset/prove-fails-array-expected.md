---
"@virtocommerce/test-automation-framework": patch
---

prove-fails keeps an array an array. A name or member chain under a text matcher, `toEqual` or `toStrictEqual` that
holds an array when the test runs (`toContainText(SETTINGS_PANEL.items)`, `toHaveText(LABELS)`, `toEqual(list)`) gets
the element `"__mutated__"` appended instead of becoming one string, so the mutated run fails on the list itself (a
string against several elements failed with a strict mode violation instead). `toHaveText` and `toContainText` with an
array literal are proved too: the first literal changes, and an array of only names, member chains and their spreads
(`[...SETTINGS_PANEL.items]`, `[first, second]`, also in `toEqual` or `arrayContaining`) gets the element appended
instead of being refused. A type cast around an expected value or a part of it (`["Profile", "Orders"] as const`,
`{ id: 1 } as Row`) no longer hides its first literal.
