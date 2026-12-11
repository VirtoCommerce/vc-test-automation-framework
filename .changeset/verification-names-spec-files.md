---
"@virtocommerce/test-automation-framework": patch
---

QA agents: `contract.mts check` refuses a `## Verification` whose run command names no spec file (only a folder or a `--grep`). It does this when the contract is written, not only under `--implemented` after the implementation. `vc-plan-implementation` and the contract template say the run command names each spec file the contract adds or changes.
