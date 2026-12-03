---
"@virtocommerce/test-automation-framework": patch
---

`prove-fails` and `test-shape` read a spec with the same syntax helpers, from `.claude/checks/spec-syntax.mts`.
`test-shape` now also counts `expect` calls written with a TypeScript wrapper, such as `(expect as Expect)(…)`.
