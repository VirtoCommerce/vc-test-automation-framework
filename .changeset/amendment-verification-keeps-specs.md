---
"@virtocommerce/test-automation-framework": patch
---

QA agents: `contract.mts check` refuses an amendment whose `#### Verification` restatement leaves out a spec file that
the Verification before it runs. A restatement replaces the whole section, so before this an amendment that changed
shared code could list only the spec it touched. `--implemented` then found no test for the other cases, and a
catch-up amendment needed another approval. The check runs on pending amendments too, so the planner fixes the
restatement before the person sees it. A spec file that no longer exists may go. A spec that a later restatement names
again is no longer missing, so a contract whose catch-up amendment already restored it stays valid.
`vc-plan-implementation`, the contract template and the QA agents guide say a restated Verification keeps every spec
file of the one before it and adds the amendment's own series.
