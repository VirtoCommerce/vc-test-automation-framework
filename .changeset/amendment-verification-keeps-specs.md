---
"@virtocommerce/test-automation-framework": patch
---

QA agents: `contract.mts check` refuses a pending amendment whose `#### Verification` restatement leaves out a spec
file that the effective Verification before it runs. A restatement replaces the whole section, so before this an
amendment that changed shared code could list only the spec it touched. `--implemented` then found no test for the
other cases, and a catch-up amendment needed another approval. The planner fixes the restatement before the person
sees it; an amendment already approved is not refused again. A spec file that no longer exists in the suite (as
`git ls-files` lists it, by any path the series may name it) may go. A spec the prose says the series no longer runs
(`no longer runs \`x.spec.ts\``) is no longer read as a command of the Verification.
`vc-plan-implementation`, the contract template and the QA agents guide say a restated Verification keeps every spec
file of the one before it and adds the amendment's own series.
