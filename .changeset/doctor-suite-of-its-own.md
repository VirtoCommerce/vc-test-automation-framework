---
"@virtocommerce/test-automation-framework": patch
---

`npx vc-qa-agents doctor` checks a suite that keeps its own layout instead of the template's. The types row is skipped,
not failed, when the suite has no `codegen` script ("its types are its own"), and only a failed codegen holds back the
first test. The first test is the template's `sign-in.spec.ts` when the suite has it; otherwise a spec where the facts'
`layout.specs` puts them (relative to the repository root, so a suite with a `suiteDir` works), a smoke spec first. A
layout with no spec skips the row with that reason.
