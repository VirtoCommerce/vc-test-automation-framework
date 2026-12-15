---
"@virtocommerce/test-automation-framework": patch
---

Every agent prompt is back under the 8000-character limit of `scan-prompts`, which five of them had passed. The
agents point to the skills that hold the detail they restated (the planner to `vc-plan-test-strategy` for the matrix
method, the judge to `prove-fails` and `expert.md` for the assertion shapes, the expert and the reviewer to
`vc-plan-implementation` Step 5 for amendments and the effective contract, the explorer to `vc-create-ui-layer` for
selectors) and keep the rules they must never bend. CI runs `scan-prompts`, so the limit holds.
