---
"@virtocommerce/test-automation-framework": patch
---

`npx vc-qa-agents doctor` checks a suite that keeps its own layout instead of the template's. The types row is skipped,
not failed, when the suite has no `codegen` script ("its types are its own"); a missing or unreadable `package.json`
fails it, and only a failed types row holds back the first test. The first test is the template's `sign-in.spec.ts`
when the suite has it; otherwise a spec where the facts' `layout.specs` puts them (relative to the repository root, so
a suite with a `suiteDir` works; `<placeholder>` or glob patterns), a smoke spec first and never one under `isolated/`.
A layout with no spec skips the row with that reason, and so does a shared stand (`STAND_MODE=shared`): doctor runs
no test on it.
